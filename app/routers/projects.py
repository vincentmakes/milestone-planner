"""
Project, Phase, and Subphase API routes.
Handles all project management operations including CRUD for projects,
phases, subphases, and their staff assignments.
"""

import json
import logging
from datetime import date
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import noload, selectinload

from app.database import get_db, get_db_readonly
from app.middleware.auth import get_current_user, require_permission
from app.models.assignment import (
    PhaseStaffAssignment,
    ProjectAssignment,
    SubphaseStaffAssignment,
)
from app.models.card_comment import CardComment
from app.models.custom_column import CustomColumnValue
from app.models.equipment import Equipment, EquipmentAssignment
from app.models.project import Project, ProjectPhase, ProjectSubphase
from app.models.site import Site
from app.models.tag import Tag
from app.models.team import Team
from app.models.user import User
from app.schemas.base import PaginationParams
from app.schemas.project import (
    PhaseCreate,
    PhaseReorderRequest,
    PhaseUpdate,
    ProjectCreate,
    ProjectDetailResponse,
    ProjectDetailsPage,
    ProjectUpdate,
    SubphaseCreate,
    SubphaseReorderRequest,
    SubphaseUpdate,
)
from app.services import approvals, change_notifications, instance_settings
from app.services.booking_segments import effective_dates
from app.services.card_status import apply_completion, apply_status
from app.services.date_range import ensure_date_order
from app.services.permissions import permission_required_detail
from app.services.project_access import (
    check_project_editor,
    project_id_for_phase,
    project_id_for_subphase,
    require_project_editor,
    user_can,
)
from app.services.project_field_rules import (
    apply_field_values,
    current_selection_ids,
    load_project_field_values,
    round_field_number,
    validate_field_values,
)
from app.services.site_access import (
    PROJECT_NOT_VISIBLE_DETAIL,
    SITE_NOT_VISIBLE_DETAIL,
    ensure_project_visible,
    ensure_site_visible,
    site_is_visible,
    visible_site_ids,
    visible_sites_clause,
)
from app.services.tag_rules import validate_project_tags
from app.services.team_rules import (
    SITE_LESS_PROJECT_TEAMS_DETAIL,
    ensure_teams_within_sites,
    load_teams,
    team_ids_of,
    team_outside_project_site_detail,
)
from app.websocket.broadcast import broadcast_change

logger = logging.getLogger(__name__)

router = APIRouter()


# ---------------------------------------------------------
# Helper Functions
# ---------------------------------------------------------


def _segment_fields(booking: Any, card_start: date, card_end: date) -> dict[str, Any]:
    """A phase / subphase booking's effective dates and ``linked`` flag."""
    start, end, linked = effective_dates(
        getattr(booking, "start_date", None),
        getattr(booking, "end_date", None),
        card_start,
        card_end,
    )
    return {"start_date": start, "end_date": end, "linked": linked}


def build_subphase_tree_optimized(
    subphases: list[ProjectSubphase],
    subphase_staff: list,  # List of staff assignment objects with subphase_id
    parent_id: int,
    parent_type: str,
    # Pre-built indexes (built once, passed through recursion)
    children_index: dict | None = None,
    staff_index: dict | None = None,
) -> list[dict]:
    """
    Build recursive subphase tree structure.

    Optimized version using pre-built indexes for O(n) performance.
    """
    # Build indexes on first call
    if children_index is None:
        # Index subphases by (parent_id, parent_type) for O(1) child lookup
        children_index = {}
        for sp in subphases:
            key = (sp.parent_id, sp.parent_type)
            if key not in children_index:
                children_index[key] = []
            children_index[key].append(sp)

        # Index staff assignments by subphase_id for O(1) lookup
        staff_index = {}
        for ssa in subphase_staff:
            sid = ssa.subphase_id
            if sid not in staff_index:
                staff_index[sid] = []
            staff_index[sid].append(ssa)

    # Get children for this parent - O(1) lookup
    key = (parent_id, parent_type)
    direct_children = children_index.get(key, [])

    children = []
    for sp in direct_children:
        # Get staff assignments for this subphase - O(1) lookup
        staff_list = staff_index.get(sp.id, []) if staff_index else []
        staff = [
            {
                "id": ssa.id,
                "subphase_id": ssa.subphase_id,
                "project_id": ssa.project_id,
                "staff_id": ssa.staff_id,
                "allocation": ssa.allocation,
                **_segment_fields(ssa, sp.start_date, sp.end_date),
                "staff_name": ssa.staff_name if hasattr(ssa, "staff_name") else None,
                "staff_role": ssa.staff_role if hasattr(ssa, "staff_role") else None,
                "approval_status": ssa.approval_status,
                "approval": getattr(ssa, "approval", None),
            }
            for ssa in staff_list
        ]

        # Parse dependencies
        deps = []
        if sp.dependencies:
            try:
                deps = json.loads(sp.dependencies)
            except json.JSONDecodeError:
                deps = []

        children.append(
            {
                "id": sp.id,
                "parent_id": sp.parent_id,
                "parent_type": sp.parent_type,
                "project_id": sp.project_id,
                "name": sp.name,
                "start_date": sp.start_date,
                "end_date": sp.end_date,
                "is_milestone": sp.is_milestone == 1,
                "sort_order": sp.sort_order,
                "depth": sp.depth,
                "completion": sp.completion,
                "status": sp.status,
                "dependencies": deps,
                "created_at": sp.created_at,
                "staffAssignments": staff,
                "children": build_subphase_tree_optimized(
                    subphases, subphase_staff, sp.id, "subphase", children_index, staff_index
                ),
            }
        )
    return children


# Keep old function name as alias for compatibility
def build_subphase_tree(
    subphases: list[ProjectSubphase], subphase_staff: list, parent_id: int, parent_type: str
) -> list[dict]:
    """Build recursive subphase tree structure (optimized)."""
    return build_subphase_tree_optimized(subphases, subphase_staff, parent_id, parent_type)


async def collect_descendant_subphase_ids(
    db: AsyncSession, parent_id: int, parent_type: str
) -> list[int]:
    """
    IDs of every subphase nested (at any depth) under a phase or subphase.

    ``project_subphases.parent_id`` is polymorphic and carries no FK, so
    nothing cascades from a deleted parent -- callers must collect the whole
    subtree themselves. Walks level by level (one query per depth, not per
    node); the starting parent itself is not included.
    """
    result = await db.execute(
        select(ProjectSubphase.id).where(
            and_(
                ProjectSubphase.parent_id == parent_id,
                ProjectSubphase.parent_type == parent_type,
            )
        )
    )
    frontier = [r[0] for r in result.all()]
    collected: list[int] = []
    seen: set[int] = set()
    while frontier:
        frontier = [i for i in frontier if i not in seen]
        if not frontier:
            break
        collected.extend(frontier)
        seen.update(frontier)
        result = await db.execute(
            select(ProjectSubphase.id).where(
                and_(
                    ProjectSubphase.parent_id.in_(frontier),
                    ProjectSubphase.parent_type == "subphase",
                )
            )
        )
        frontier = [r[0] for r in result.all()]
    return collected


async def delete_subphases_and_dependents(db: AsyncSession, subphase_ids: list[int]) -> None:
    """
    Delete subphase rows plus everything that hangs off them without an FK.

    Staff assignments are FK-linked but removed explicitly (bulk delete, no
    ORM cascade); card comments and custom-column values are polymorphic
    ``(entity_type, entity_id)`` rows with no FK at all.
    """
    if not subphase_ids:
        return
    await db.execute(
        delete(SubphaseStaffAssignment).where(SubphaseStaffAssignment.subphase_id.in_(subphase_ids))
    )
    await db.execute(
        delete(CardComment).where(
            CardComment.entity_type == "subphase",
            CardComment.entity_id.in_(subphase_ids),
        )
    )
    await db.execute(
        delete(CustomColumnValue).where(
            CustomColumnValue.entity_type == "subphase",
            CustomColumnValue.entity_id.in_(subphase_ids),
        )
    )
    # parent_id has no FK, so one statement removes the whole subtree.
    await db.execute(delete(ProjectSubphase).where(ProjectSubphase.id.in_(subphase_ids)))


async def delete_project_polymorphic_rows(db: AsyncSession, project_ids: list[int]) -> None:
    """
    Delete what hangs off whole projects through polymorphic rows (no FK).

    Card comments and custom-column values point at a project / phase /
    subphase by ``(entity_type, entity_id)`` and nothing cascades to them, so
    deleting a project -- directly or with its site -- must remove them
    explicitly (B2-8). Subphases go through delete_subphases_and_dependents
    (their staff assignments, comments, values and rows); the phase and
    project rows themselves are left to the caller (bulk or ORM delete).
    """
    if not project_ids:
        return
    subphase_ids = list(
        (
            await db.execute(
                select(ProjectSubphase.id).where(ProjectSubphase.project_id.in_(project_ids))
            )
        )
        .scalars()
        .all()
    )
    await delete_subphases_and_dependents(db, subphase_ids)

    phase_ids = select(ProjectPhase.id).where(ProjectPhase.project_id.in_(project_ids))
    await db.execute(
        delete(CustomColumnValue).where(
            or_(
                and_(
                    CustomColumnValue.entity_type == "project",
                    CustomColumnValue.entity_id.in_(project_ids),
                ),
                and_(
                    CustomColumnValue.entity_type == "phase",
                    CustomColumnValue.entity_id.in_(phase_ids),
                ),
            )
        )
    )
    # Every comment carries its project_id (FK CASCADE in the database, but
    # explicit here so the ORM delete path and the DB agree).
    await db.execute(delete(CardComment).where(CardComment.project_id.in_(project_ids)))


async def _require_user_exists(db: AsyncSession, user_id: int, detail: str) -> None:
    found = (await db.execute(select(User.id).where(User.id == user_id))).scalar_one_or_none()
    if found is None:
        raise HTTPException(status_code=404, detail=detail)


# Responses embed {id, name, color} only: skip the tags' site and
# team links (Tag.sites / Tag.teams are selectin-loaded by default -- one more
# query each per request).
# NEVER combine this loader with validate_project_tags() in the same session:
# noload sets Tag.sites and Tag.teams to empty lists on every tag it loads, and
# a later query (even validate_project_tags' own selectinload) does not refresh
# an object already in the identity map -- a site- or team-restricted tag would
# then wrongly pass or fail the site and team checks.
_PROJECT_TAGS_FOR_RESPONSE = selectinload(Project.tags).options(
    noload(Tag.sites), noload(Tag.teams)
)

# Project.field_values / field_selections are selectin by default (two more
# queries, plus the items' sites and teams). Responses read the values with
# load_project_field_values() (two column queries for the whole list), and the
# paths that never touch them skip them.
_FIELD_VALUES_NOT_LOADED = (noload(Project.field_values), noload(Project.field_selections))


def _tag_dict(tag: Tag) -> dict:
    """A tag as embedded in a project response."""
    return {"id": tag.id, "name": tag.name, "color": tag.color}


def _ensure_project_teams(teams: list[Team], site_id: int | None) -> None:
    """400 when a site-less project gets teams or a team is not at the project's site."""
    if not teams:
        return
    if site_id is None:
        raise HTTPException(status_code=400, detail=SITE_LESS_PROJECT_TEAMS_DETAIL)
    ensure_teams_within_sites(teams, [site_id], team_outside_project_site_detail)


async def _require_site_exists(db: AsyncSession, site_id: int) -> None:
    found = (await db.execute(select(Site.id).where(Site.id == site_id))).scalar_one_or_none()
    if found is None:
        raise HTTPException(status_code=404, detail="Site not found")


# ---------------------------------------------------------
# Project Routes
# ---------------------------------------------------------


async def _project_list_filters(
    request: Request,
    db: AsyncSession,
    user: User,
    site_id: int | None,
    include_other_sites: str | None,
    archived: str | None,
) -> list[Any]:
    """
    The WHERE clauses of a project listing (``GET /projects`` and
    ``GET /projects/details``), after its permission checks: 403 for
    ``includeOtherSites=true`` without ``views.crosssite``, ``archived=true``
    without ``views.archived`` and a ``siteId`` outside the visible sites.
    """
    permissions = user.permissions
    cross_site = include_other_sites == "true"
    if cross_site and not permissions.has("views.crosssite"):
        raise HTTPException(status_code=403, detail=permission_required_detail("views.crosssite"))
    if archived == "true" and not permissions.has("views.archived"):
        raise HTTPException(status_code=403, detail=permission_required_detail("views.archived"))
    # 'all' without views.archived quietly leaves the archived projects out.
    with_archived = archived == "all" and permissions.has("views.archived")

    visible = await visible_site_ids(request, db, user)
    if site_id and not site_is_visible(visible, site_id):
        raise HTTPException(status_code=403, detail=SITE_NOT_VISIBLE_DETAIL)

    filters: list[Any] = []
    if archived == "true":
        filters.append(Project.archived == 1)
    elif not with_archived:
        filters.append(or_(Project.archived == 0, Project.archived.is_(None)))
    if site_id and not cross_site:
        filters.append(Project.site_id == int(site_id))
    else:
        in_visible = visible_sites_clause(Project.site_id, visible)
        if in_visible is not None:
            filters.append(in_visible)
    return filters


def _project_rows_query() -> Any:
    """``(project, site_name, pm_name)`` rows, tags loaded for the response."""
    return (
        select(
            Project,
            Site.name.label("site_name"),
            (User.first_name + " " + User.last_name).label("pm_name"),
        )
        .outerjoin(Site, Project.site_id == Site.id)
        .outerjoin(User, Project.pm_id == User.id)
        .options(_PROJECT_TAGS_FOR_RESPONSE, *_FIELD_VALUES_NOT_LOADED)
    )


async def _project_page(
    db: AsyncSession, filters: list[Any], pagination: PaginationParams
) -> tuple[int, list[Any]]:
    """``(total, rows)`` of one page of the listing, ordered like the list."""
    base_filter = select(Project.id).where(*filters)
    total = (
        await db.execute(select(func.count()).select_from(base_filter.subquery()))
    ).scalar() or 0
    # id breaks start_date ties so the order (and page boundaries) is deterministic.
    query = (
        _project_rows_query()
        .where(*filters)
        .order_by(Project.start_date, Project.id)
        .offset(pagination.offset)
        .limit(pagination.limit)
    )
    return total, list((await db.execute(query)).all())


def _project_fields(project: Project, site_name: str | None, pm_name: str | None) -> dict:
    """The project's own fields, as both the list and the detail bodies carry them."""
    return {
        "id": project.id,
        "name": project.name,
        "site_id": project.site_id,
        "site_name": site_name,
        "customer": project.customer,
        "pm_id": project.pm_id,
        "pm_name": pm_name,
        "sales_pm": project.sales_pm,
        "confirmed": project.confirmed,
        "volume": project.volume,
        "start_date": project.start_date,
        "end_date": project.end_date,
        "notes": project.notes,
        "archived": project.archived,
        "created_at": project.created_at,
        "updated_at": project.updated_at,
    }


class _StaffAssignmentWithName:
    """A phase / subphase booking with its person's name and open request."""

    def __init__(self, assignment: Any, staff_name: Any, staff_role: Any, approval: Any):
        self.id = assignment.id
        self.phase_id = getattr(assignment, "phase_id", None)
        self.subphase_id = getattr(assignment, "subphase_id", None)
        self.project_id = assignment.project_id
        self.staff_id = assignment.staff_id
        self.allocation = assignment.allocation
        # Own dates of an unlinked segment (None = linked, follows the card).
        self.start_date = assignment.start_date
        self.end_date = assignment.end_date
        self.staff_name = staff_name
        self.staff_role = staff_role
        # 'pending' = a self-booking awaiting approval; `approval` = the
        # open request on the row (pending create, change or removal).
        self.approval_status = assignment.approval_status
        self.approval = approval


def _parse_dependencies(raw: str | None) -> list:
    if not raw:
        return []
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return []


def _group_by_project(items: Any, project_id_of: Any = None) -> dict[int, list]:
    """Group rows by project, keeping the query's order within each project."""
    grouped: dict[int, list] = {}
    for item in items:
        pid = project_id_of(item) if project_id_of else item.project_id
        grouped.setdefault(pid, []).append(item)
    return grouped


async def build_project_details(db: AsyncSession, user: User, rows: list[Any]) -> list[dict]:
    """
    The ``GET /projects/{id}`` body of each ``(project, site_name, pm_name)``
    row, in the rows' order -- the one builder of the single read and of
    ``GET /projects/details``, so the two cannot drift apart.

    A constant number of queries whatever the number of projects: phases,
    subphases, phase / subphase / project bookings and equipment bookings
    with ``project_id IN (...)`` (six), the open approval requests (one, plus
    the policies when any is pending) and the field values (two). None for
    no rows.
    """
    if not rows:
        return []
    ids = [row[0].id for row in rows]

    phases_by_project = _group_by_project(
        (
            await db.execute(
                select(ProjectPhase)
                .where(ProjectPhase.project_id.in_(ids))
                .order_by(ProjectPhase.sort_order, ProjectPhase.start_date, ProjectPhase.id)
            )
        )
        .scalars()
        .all()
    )
    subphases_by_project = _group_by_project(
        (
            await db.execute(
                select(ProjectSubphase)
                .where(ProjectSubphase.project_id.in_(ids))
                .order_by(
                    ProjectSubphase.depth,
                    ProjectSubphase.sort_order,
                    ProjectSubphase.start_date,
                    ProjectSubphase.id,
                )
            )
        )
        .scalars()
        .all()
    )
    staff_name = (User.first_name + " " + User.last_name).label("staff_name")
    staff_role = User.job_title.label("staff_role")
    phase_staff_rows = _group_by_project(
        (
            await db.execute(
                select(PhaseStaffAssignment, staff_name, staff_role)
                .join(User, PhaseStaffAssignment.staff_id == User.id)
                .where(PhaseStaffAssignment.project_id.in_(ids))
                .order_by(PhaseStaffAssignment.id)
            )
        ).all(),
        lambda r: r[0].project_id,
    )
    subphase_staff_rows = _group_by_project(
        (
            await db.execute(
                select(SubphaseStaffAssignment, staff_name, staff_role)
                .join(User, SubphaseStaffAssignment.staff_id == User.id)
                .where(SubphaseStaffAssignment.project_id.in_(ids))
                .order_by(SubphaseStaffAssignment.id)
            )
        ).all(),
        lambda r: r[0].project_id,
    )
    project_staff_rows = _group_by_project(
        (
            await db.execute(
                select(ProjectAssignment, staff_name, staff_role)
                .join(User, ProjectAssignment.staff_id == User.id)
                .where(ProjectAssignment.project_id.in_(ids))
                .order_by(ProjectAssignment.id)  # stable - dragging must not reorder rows
            )
        ).all(),
        lambda r: r[0].project_id,
    )
    equipment_rows = _group_by_project(
        (
            await db.execute(
                select(
                    EquipmentAssignment,
                    Equipment.name.label("equipment_name"),
                    Equipment.type.label("equipment_type"),
                )
                .join(Equipment, EquipmentAssignment.equipment_id == Equipment.id)
                .where(EquipmentAssignment.project_id.in_(ids))
                .order_by(EquipmentAssignment.id)  # stable - dragging must not reorder rows
            )
        ).all(),
        lambda r: r[0].project_id,
    )
    # Open approval requests, keyed (level, assignment id), per project.
    approval_indexes = await approvals.project_approval_indexes(
        db, user, {row[0].id: row[0].pm_id for row in rows}
    )
    field_values = await load_project_field_values(db, ids)

    bodies = []
    for project, site_name, pm_name in rows:
        approval_index = approval_indexes[project.id]
        phase_staff = [
            _StaffAssignmentWithName(r[0], r[1], r[2], approval_index.get(("phase", r[0].id)))
            for r in phase_staff_rows.get(project.id, [])
        ]
        subphase_staff = [
            _StaffAssignmentWithName(r[0], r[1], r[2], approval_index.get(("subphase", r[0].id)))
            for r in subphase_staff_rows.get(project.id, [])
        ]
        subphases_raw = subphases_by_project.get(project.id, [])
        phases = []
        for p in phases_by_project.get(project.id, []):
            staff = [
                {
                    "id": psa.id,
                    "phase_id": psa.phase_id,
                    "project_id": psa.project_id,
                    "staff_id": psa.staff_id,
                    "allocation": psa.allocation,
                    **_segment_fields(psa, p.start_date, p.end_date),
                    "staff_name": psa.staff_name,
                    "staff_role": psa.staff_role,
                    "approval_status": psa.approval_status,
                    "approval": psa.approval,
                }
                for psa in phase_staff
                if psa.phase_id == p.id
            ]
            phases.append(
                {
                    "id": p.id,
                    "project_id": p.project_id,
                    "type": p.type,
                    "start_date": p.start_date,
                    "end_date": p.end_date,
                    "is_milestone": p.is_milestone == 1,
                    "sort_order": p.sort_order,
                    "completion": p.completion,
                    "status": p.status,
                    "dependencies": _parse_dependencies(p.dependencies),
                    "created_at": p.created_at,
                    "staffAssignments": staff,
                    "children": build_subphase_tree(subphases_raw, subphase_staff, p.id, "phase"),
                }
            )
        staff_assignments = [
            {
                "id": r[0].id,
                "project_id": r[0].project_id,
                "staff_id": r[0].staff_id,
                "allocation": r[0].allocation,
                "start_date": r[0].start_date,
                "end_date": r[0].end_date,
                "linked": False,
                "staff_name": r[1],
                "staff_role": r[2],
                "approval_status": r[0].approval_status,
                "approval": approval_index.get(("project", r[0].id)),
            }
            for r in project_staff_rows.get(project.id, [])
        ]
        equipment_assignments = [
            {
                "created_at": r[0].created_at,
                "end_date": r[0].end_date,
                "equipment_id": r[0].equipment_id,
                "equipment_name": r[1],
                "equipment_type": r[2],
                "id": r[0].id,
                "note": r[0].note,
                "project_id": r[0].project_id,
                "start_date": r[0].start_date,
            }
            for r in equipment_rows.get(project.id, [])
        ]
        bodies.append(
            {
                **_project_fields(project, site_name, pm_name),
                "phases": phases,
                "staffAssignments": staff_assignments,
                "equipmentAssignments": equipment_assignments,
                "tags": [_tag_dict(t) for t in project.tags],
                "team_ids": project.team_ids,
                "field_values": field_values[project.id],
            }
        )
    return bodies


@router.get("/projects")
async def get_projects(
    request: Request,
    siteId: int | None = Query(None),
    includeOtherSites: str | None = Query(None),
    archived: str | None = Query(None),
    pagination: PaginationParams = Depends(),
    db: AsyncSession = Depends(get_db_readonly),
    user: User = Depends(get_current_user),
):
    """
    Get list of projects with pagination, at the user's visible sites only.

    Query params:
    - siteId: Filter by site (a site outside the visible ones: 403)
    - includeOtherSites: If 'true', list the projects of every visible site,
      ``siteId`` notwithstanding (needs ``views.crosssite``); projects keep
      their real details, as everywhere a site is visible
    - archived: 'true' for archived only (needs ``views.archived``), 'all'
      for all (archived ones only with ``views.archived``), default is
      non-archived
    - offset: Number of items to skip (default 0)
    - limit: Max items to return (default 50, max 200)

    Matches: GET /api/projects
    """
    filters = await _project_list_filters(request, db, user, siteId, includeOtherSites, archived)
    total, rows = await _project_page(db, filters, pagination)

    # Field values of the shown projects: two queries for the whole page.
    field_values = await load_project_field_values(db, [row[0].id for row in rows])

    projects = [
        {
            **_project_fields(project, site_name, pm_name),
            "tags": [_tag_dict(t) for t in project.tags],
            "team_ids": project.team_ids,
            "field_values": field_values[project.id],
        }
        for project, site_name, pm_name in rows
    ]

    return {
        "items": projects,
        "total": total,
        "offset": pagination.offset,
        "limit": pagination.limit,
    }


# Declared before /projects/{project_id}: "details" is no project id.
@router.get("/projects/details", response_model=ProjectDetailsPage)
async def get_project_details(
    request: Request,
    siteId: int | None = Query(None),
    includeOtherSites: str | None = Query(None),
    archived: str | None = Query(None),
    pagination: PaginationParams = Depends(),
    db: AsyncSession = Depends(get_db_readonly),
    user: User = Depends(get_current_user),
):
    """
    A page of the project listing with every project's full body: the
    projects ``GET /projects`` lists for the same parameters (same visible
    sites, same ``archived`` / ``siteId`` / ``includeOtherSites`` rules and
    403s, same order and pagination, max 200 per page), each exactly as
    ``GET /projects/{id}`` returns it (``build_project_details``). A constant
    number of queries per page: the frontend loads every project with one
    request per page instead of one per project.

    Matches: GET /api/projects/details
    """
    filters = await _project_list_filters(request, db, user, siteId, includeOtherSites, archived)
    total, rows = await _project_page(db, filters, pagination)
    return {
        "items": await build_project_details(db, user, rows),
        "total": total,
        "offset": pagination.offset,
        "limit": pagination.limit,
    }


@router.get("/projects/{project_id}", response_model=ProjectDetailResponse)
async def get_project(
    project_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db_readonly),
    user: User = Depends(get_current_user),
):
    """
    Get single project with all nested data (phases, subphases, assignments).

    403 outside the user's visible sites, and for an archived project without
    ``views.archived``.

    Matches: GET /api/projects/:id
    """
    row = (await db.execute(_project_rows_query().where(Project.id == project_id))).first()
    if not row:
        raise HTTPException(status_code=404, detail="Project not found")
    project = row[0]

    if not site_is_visible(await visible_site_ids(request, db, user), project.site_id):
        raise HTTPException(status_code=403, detail=PROJECT_NOT_VISIBLE_DETAIL)
    if project.archived and not user.permissions.has("views.archived"):
        raise HTTPException(status_code=403, detail=permission_required_detail("views.archived"))

    return (await build_project_details(db, user, [row]))[0]


@router.post("/projects")
async def create_project(
    data: ProjectCreate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("projects.create")),
):
    """
    Create a new project.

    Matches: POST /api/projects
    """
    # At a visible site (a site-less project needs sites.view_all), then
    # unknown references are a 404, not an FK violation (500).
    await ensure_site_visible(request, db, user, data.site_id)
    if data.site_id is not None:
        await _require_site_exists(db, data.site_id)
    if data.pm_id is not None:
        await _require_user_exists(db, data.pm_id, "Project manager not found")

    # Teams at the project's site (400); unknown ids dropped (What-If replays).
    teams = await load_teams(db, data.team_ids or [], strict=False)
    _ensure_project_teams(teams, data.site_id)

    # Site and team applicability + single-select groups (400); unknown ids dropped.
    tag_objs = await validate_project_tags(db, data.site_id, data.tag_ids or [], team_ids_of(teams))
    # Project-field values: types, items of their field, site / team scope (400 / 422).
    field_values = await validate_field_values(
        db, data.site_id, team_ids_of(teams), data.field_values or {}
    )

    # Volume is kept to its Format (the volume_decimals setting), like a number field.
    volume = data.volume
    if volume is not None:
        volume = round_field_number(volume, await instance_settings.volume_decimals(db))

    project = Project(
        name=data.name,
        site_id=data.site_id,
        customer=data.customer,
        pm_id=data.pm_id,
        sales_pm=data.sales_pm,
        confirmed=1 if data.confirmed else 0,
        volume=volume,
        start_date=data.start_date,
        end_date=data.end_date,
        notes=data.notes,
        tags=tag_objs,
        teams=teams,
        field_values=[],
        field_selections=[],
    )
    apply_field_values(project, field_values)

    db.add(project)
    await db.flush()  # Get the project ID

    # Create phases if provided
    if data.phases:
        for index, phase_data in enumerate(data.phases):
            phase = ProjectPhase(
                project_id=project.id,
                type=phase_data.type,
                start_date=phase_data.start_date,
                end_date=phase_data.end_date,
                is_milestone=1 if phase_data.is_milestone else 0,
                sort_order=index,
            )
            db.add(phase)

    await db.commit()

    await broadcast_change(
        request=request,
        user=user,
        entity_type="project",
        entity_id=project.id,
        project_id=project.id,
        action="create",
        summary=project.name,
    )
    # A project created for someone else: its manager is told. Creating one's
    # own project (the common case) or one without a manager tells nobody, so
    # no delivery runs at all.
    if data.pm_id is not None and data.pm_id != user.id:
        await change_notifications.deliver(
            db,
            request,
            user.id,
            change_notifications.manager_intents(
                user, project_id=project.id, project_name=project.name, pm_id=data.pm_id
            ),
        )

    return {"id": project.id, "success": True}


@router.put("/projects/{project_id}")
async def update_project(
    project_id: int,
    data: ProjectUpdate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Update a project.

    ``projects.edit_any``, or the project's manager through the PM bundle (who
    may change every field, including handing the project over via `pm_id`;
    an explicit ``null`` clears it, an omitted one leaves it).
    Changing ``archived`` needs ``projects.archive`` (also in the bundle); a
    request that only archives or restores needs nothing else.

    Matches: PUT /api/projects/:id
    """
    # The field values are needed only when they are written or re-checked.
    touches_fields = data.field_values is not None or data.team_ids is not None
    result = await db.execute(
        select(Project)
        .options(
            selectinload(Project.tags),
            selectinload(Project.teams),
            *(() if touches_fields else _FIELD_VALUES_NOT_LOADED),
        )
        .where(Project.id == project_id)
    )
    project = result.scalar_one_or_none()

    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    await ensure_site_visible(request, db, user, project.site_id, PROJECT_NOT_VISIBLE_DETAIL)

    sent = {field for field in data.model_fields_set if getattr(data, field) is not None}
    # An explicit null clears the manager: an edit like any other.
    clearing_pm = "pm_id" in data.model_fields_set and data.pm_id is None
    if clearing_pm and project.pm_id is not None:
        sent.add("pm_id")
    archiving = "archived" in sent and bool(data.archived) != bool(project.archived)
    if sent - {"archived"} or not archiving:
        check_project_editor(user, project.pm_id)
    if archiving and not user_can(user, "projects.archive", project.pm_id):
        raise HTTPException(status_code=403, detail=permission_required_detail("projects.archive"))
    before = {name: getattr(project, name) for name in change_notifications.PROJECT_FIELDS}

    # Update fields if provided
    if data.name is not None:
        project.name = data.name
    if data.customer is not None:
        project.customer = data.customer
    if data.pm_id is not None:
        if data.pm_id != project.pm_id:
            await _require_user_exists(db, data.pm_id, "Project manager not found")
        project.pm_id = data.pm_id
    elif clearing_pm:
        project.pm_id = None
    if data.sales_pm is not None:
        project.sales_pm = data.sales_pm
    if data.confirmed is not None:
        project.confirmed = 1 if data.confirmed else 0
    if data.volume is not None:
        # Rounded to Volume's format. A stored value that already reads the
        # same is kept: tenants provisioned with a REAL column hand back 12.7
        # as 12.699999809..., and every dialog save would otherwise be a change.
        decimals = await instance_settings.volume_decimals(db)
        volume = round_field_number(data.volume, decimals)
        if project.volume is None or round_field_number(project.volume, decimals) != volume:
            project.volume = volume
    if data.start_date is not None:
        project.start_date = data.start_date
    if data.end_date is not None:
        project.end_date = data.end_date
    if data.start_date is not None or data.end_date is not None:
        ensure_date_order(project.start_date, project.end_date)
    if data.notes is not None:
        project.notes = data.notes
    if data.archived is not None:
        project.archived = 1 if data.archived else 0

    # Replace team / tag assignments if provided (None = no change, [] = clear
    # all), checked against the project's own site (ProjectUpdate cannot move
    # it). Unknown team ids are dropped (What-If replays). A team change
    # re-validates the current tags: a project never keeps a tag its new teams
    # exclude.
    if data.team_ids is not None:
        teams = await load_teams(db, data.team_ids, strict=False)
        _ensure_project_teams(teams, project.site_id)
        project.teams = teams
    if data.tag_ids is not None or data.team_ids is not None:
        tag_ids = data.tag_ids if data.tag_ids is not None else [t.id for t in project.tags]
        project.tags = await validate_project_tags(db, project.site_id, tag_ids, project.team_ids)
    # Field values given are written; a team change re-checks the items the
    # project already holds too (an item limited to teams it left: 400).
    if touches_fields:
        wanted: dict[int, Any] = {}
        if data.team_ids is not None:
            wanted.update(current_selection_ids(project))
        wanted.update(data.field_values or {})
        apply_field_values(
            project, await validate_field_values(db, project.site_id, project.team_ids, wanted)
        )
    intents = change_notifications.project_update_intents(
        user,
        project_id=project_id,
        project_name=project.name,
        before=before,
        after={name: getattr(project, name) for name in change_notifications.PROJECT_FIELDS},
    )

    await db.commit()

    await broadcast_change(
        request=request,
        user=user,
        entity_type="project",
        entity_id=project_id,
        project_id=project_id,
        action="update",
        summary=project.name,
    )
    await change_notifications.deliver(db, request, user.id, intents)

    return {"success": True}


@router.delete("/projects/{project_id}")
async def delete_project(
    project_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("projects.delete")),
):
    """
    Delete a project and all related data (``projects.delete``; never through
    the PM bundle).

    Matches: DELETE /api/projects/:id
    """
    # Value rows and selections go with the project (ON DELETE CASCADE).
    result = await db.execute(
        select(Project).options(*_FIELD_VALUES_NOT_LOADED).where(Project.id == project_id)
    )
    project = result.scalar_one_or_none()

    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    await ensure_site_visible(request, db, user, project.site_id, PROJECT_NOT_VISIBLE_DETAIL)

    project_name = project.name

    # Its approval requests cascade with the project; close them first so the
    # requesters and approvers are told their items are gone.
    effects = await approvals.cancel_for_entity(db, user, project_id=project_id, whole_project=True)
    # Who to tell, resolved before anything is deleted (the notifications
    # carry no project_id: the FK cascade would remove them).
    intents = change_notifications.project_deleted_intents(
        user,
        project_name=project_name,
        pm_id=project.pm_id,
        bookers=await change_notifications.approved_bookers(db, project_id=project_id),
    )

    # Polymorphic rows first (comments, custom-column values, the subphase
    # subtree with its assignments) -- nothing cascades to them.
    await delete_project_polymorphic_rows(db, [project_id])

    # Delete related data (cascade should handle most, but be explicit)
    await db.execute(ProjectPhase.__table__.delete().where(ProjectPhase.project_id == project_id))
    await db.execute(
        ProjectAssignment.__table__.delete().where(ProjectAssignment.project_id == project_id)
    )
    await db.execute(
        EquipmentAssignment.__table__.delete().where(EquipmentAssignment.project_id == project_id)
    )

    await db.delete(project)
    await db.commit()

    await broadcast_change(
        request=request,
        user=user,
        entity_type="project",
        entity_id=project_id,
        project_id=project_id,
        action="delete",
        summary=project_name,
    )
    await approvals.publish(request, user, effects)
    await change_notifications.deliver(db, request, user.id, intents)

    return {"success": True}


# ---------------------------------------------------------
# Phase Routes
# ---------------------------------------------------------


@router.post("/projects/{project_id}/phases")
async def create_phase(
    project_id: int,
    data: PhaseCreate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Add a phase to a project.

    Matches: POST /api/projects/:id/phases
    """
    # 404 if the project does not exist, 403 unless editor (edit_any or the PM)
    await ensure_project_visible(request, db, user, project_id)
    await require_project_editor(db, user, project_id)

    # Determine sort_order
    if data.order_index is not None:
        # Insert at specific position - shift existing phases
        await db.execute(
            update(ProjectPhase)
            .where(ProjectPhase.project_id == project_id)
            .where(ProjectPhase.sort_order >= data.order_index)
            .values(sort_order=ProjectPhase.sort_order + 1)
        )
        sort_order = data.order_index
    else:
        # Get max sort_order and append
        max_result = await db.execute(
            select(func.max(ProjectPhase.sort_order)).where(ProjectPhase.project_id == project_id)
        )
        # A maximum of 0 is a real row, not "no rows": compare with None.
        current_max = max_result.scalar()
        max_order = -1 if current_max is None else current_max
        sort_order = max_order + 1

    # Create phase
    phase = ProjectPhase(
        project_id=project_id,
        type=data.type,
        start_date=data.start_date,
        end_date=data.end_date,
        is_milestone=1 if data.is_milestone else 0,
        sort_order=sort_order,
        dependencies=json.dumps(data.dependencies) if data.dependencies else None,
    )

    db.add(phase)
    await db.commit()

    await broadcast_change(
        request=request,
        user=user,
        entity_type="phase",
        entity_id=phase.id,
        project_id=project_id,
        action="create",
        summary=phase.type,
    )
    await change_notifications.deliver(
        db,
        request,
        user.id,
        change_notifications.card_added_intents(
            user,
            project_id=project_id,
            entity_type="phase",
            entity_id=phase.id,
            name=phase.type,
            start=phase.start_date,
            end=phase.end_date,
        ),
    )

    return {"id": phase.id, "success": True}


@router.put("/phases/{phase_id}")
async def update_phase(
    phase_id: int,
    data: PhaseUpdate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Update a phase.

    Matches: PUT /api/phases/:id
    """
    result = await db.execute(select(ProjectPhase).where(ProjectPhase.id == phase_id))
    phase = result.scalar_one_or_none()

    if not phase:
        raise HTTPException(status_code=404, detail="Phase not found")

    project_id = phase.project_id
    await ensure_project_visible(request, db, user, project_id)
    await require_project_editor(db, user, project_id)

    if data.type is not None:
        phase.type = data.type
    old_dates = (phase.start_date, phase.end_date)
    if data.start_date is not None:
        phase.start_date = data.start_date
    if data.end_date is not None:
        phase.end_date = data.end_date
    if data.start_date is not None or data.end_date is not None:
        ensure_date_order(phase.start_date, phase.end_date)
    if data.is_milestone is not None:
        phase.is_milestone = 1 if data.is_milestone else 0
    if data.dependencies is not None:
        phase.dependencies = json.dumps(data.dependencies)
    # Completion first, then status: a request carrying both resolves toward the
    # explicit status. Both go through card_status so the Kanban board agrees.
    # An explicit `"completion": null` (the slider's "clear") resets to 0 % /
    # To Do; an omitted field leaves completion untouched.
    if "completion" in data.model_fields_set:
        apply_completion(phase, data.completion if data.completion is not None else 0)
    if data.status is not None:
        apply_status(phase, data.status)
    # Only a move of the start or end notifies (not a rename, dependency,
    # status, completion or milestone change).
    new_dates = (phase.start_date, phase.end_date)
    intents = (
        change_notifications.card_moved_intents(
            user,
            project_id=project_id,
            entity_type="phase",
            entity_id=phase_id,
            name=phase.type,
            old=old_dates,
            new=new_dates,
            bookers=await change_notifications.card_bookings(db, "phase", phase_id),
        )
        if new_dates != old_dates
        else []
    )
    # Unlinked segments follow the card: translated on a move, clamped on a
    # shrink, moved by weekdays when the drag says so (fit_segments_to_card),
    # in this transaction.
    if new_dates != old_dates:
        await approvals.fit_card_bookings(
            db, "phase", phase_id, old_dates, new_dates, weekday_move=data.weekday_move
        )

    await db.commit()

    # Broadcast change to other users
    await broadcast_change(
        request=request,
        user=user,
        entity_type="phase",
        entity_id=phase_id,
        project_id=project_id,
        action="update",
    )
    await change_notifications.deliver(db, request, user.id, intents)

    return {"success": True}


@router.delete("/phases/{phase_id}")
async def delete_phase(
    phase_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Delete a phase.

    Matches: DELETE /api/phases/:id
    """
    result = await db.execute(select(ProjectPhase).where(ProjectPhase.id == phase_id))
    phase = result.scalar_one_or_none()

    if not phase:
        raise HTTPException(status_code=404, detail="Phase not found")

    project_id = phase.project_id
    await ensure_project_visible(request, db, user, project_id)
    await require_project_editor(db, user, project_id)
    phase_type = phase.type

    # Subphases point at the phase through a polymorphic parent_id with no
    # FK, so the whole subtree (and its assignments, comments and column
    # values) must be removed explicitly or it is orphaned.
    subphase_ids = await collect_descendant_subphase_ids(db, phase_id, "phase")
    # Pending approval requests on the phase or its subtree expire
    # (target_deleted) before their rows go with it.
    effects = await approvals.cancel_for_entity(
        db, user, project_id=project_id, phase_ids=[phase_id], subphase_ids=subphase_ids
    )
    intents = change_notifications.card_deleted_intents(
        user,
        project_id=project_id,
        name=phase_type,
        bookers=await change_notifications.approved_bookers(
            db, phase_ids=[phase_id], subphase_ids=subphase_ids
        ),
    )
    await delete_subphases_and_dependents(db, subphase_ids)

    # card_comments / custom_column_values are polymorphic and carry no FK
    # either, so the phase's own rows go explicitly too.
    await db.execute(
        delete(CardComment).where(
            CardComment.entity_type == "phase",
            CardComment.entity_id == phase_id,
        )
    )
    await db.execute(
        delete(CustomColumnValue).where(
            CustomColumnValue.entity_type == "phase",
            CustomColumnValue.entity_id == phase_id,
        )
    )

    # ORM cascade covers phase.staff_assignments.
    await db.delete(phase)
    await db.commit()

    await broadcast_change(
        request=request,
        user=user,
        entity_type="phase",
        entity_id=phase_id,
        project_id=project_id,
        action="delete",
        summary=phase_type,
    )
    await approvals.publish(request, user, effects)
    await change_notifications.deliver(db, request, user.id, intents)

    return {"success": True}


@router.put("/projects/{project_id}/phases/reorder")
async def reorder_phases(
    project_id: int,
    data: PhaseReorderRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Reorder phases within a project.

    Matches: PUT /api/projects/:id/phases/reorder
    """
    await ensure_project_visible(request, db, user, project_id)
    await require_project_editor(db, user, project_id)

    for index, phase_id in enumerate(data.phase_order):
        await db.execute(
            ProjectPhase.__table__.update()
            .where(and_(ProjectPhase.id == phase_id, ProjectPhase.project_id == project_id))
            .values(sort_order=index)
        )

    await db.commit()

    await broadcast_change(
        request=request,
        user=user,
        entity_type="project",
        entity_id=project_id,
        project_id=project_id,
        action="update",
        summary="reordered phases",
    )

    return {"success": True}


# ---------------------------------------------------------
# Subphase Routes
# ---------------------------------------------------------


@router.post("/phases/{phase_id}/subphases")
async def create_subphase_under_phase(
    phase_id: int,
    data: SubphaseCreate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Add a subphase to a phase.

    Matches: POST /api/phases/:phaseId/subphases
    """
    # Verify phase exists
    result = await db.execute(select(ProjectPhase).where(ProjectPhase.id == phase_id))
    phase = result.scalar_one_or_none()
    if not phase:
        raise HTTPException(status_code=404, detail="Phase not found")

    # The subphase belongs to the phase's project; `data.project_id` is ignored
    # (a client could otherwise file it under a project it cannot edit).
    project_id = phase.project_id
    await ensure_project_visible(request, db, user, project_id)
    await require_project_editor(db, user, project_id)

    # Determine sort_order
    if data.order_index is not None:
        # Insert at specific position - shift existing subphases
        await db.execute(
            update(ProjectSubphase)
            .where(
                and_(
                    ProjectSubphase.parent_id == phase_id,
                    ProjectSubphase.parent_type == "phase",
                    ProjectSubphase.sort_order >= data.order_index,
                )
            )
            .values(sort_order=ProjectSubphase.sort_order + 1)
        )
        sort_order = data.order_index
    else:
        # Get max sort_order and append
        max_result = await db.execute(
            select(func.max(ProjectSubphase.sort_order)).where(
                and_(ProjectSubphase.parent_id == phase_id, ProjectSubphase.parent_type == "phase")
            )
        )
        max_order = max_result.scalar() or 0
        sort_order = max_order + 1

    subphase = ProjectSubphase(
        parent_id=phase_id,
        parent_type="phase",
        project_id=project_id,
        name=data.name,
        start_date=data.start_date,
        end_date=data.end_date,
        is_milestone=1 if data.is_milestone else 0,
        depth=1,
        sort_order=sort_order,
        dependencies=json.dumps(data.dependencies) if data.dependencies else None,
    )

    db.add(subphase)
    await db.commit()

    await broadcast_change(
        request=request,
        user=user,
        entity_type="subphase",
        entity_id=subphase.id,
        project_id=subphase.project_id,
        action="create",
        summary=subphase.name,
    )
    await change_notifications.deliver(
        db,
        request,
        user.id,
        change_notifications.card_added_intents(
            user,
            project_id=project_id,
            entity_type="subphase",
            entity_id=subphase.id,
            name=subphase.name,
            start=subphase.start_date,
            end=subphase.end_date,
        ),
    )

    return {
        "id": subphase.id,
        "parent_id": subphase.parent_id,
        "parent_type": subphase.parent_type,
        "project_id": subphase.project_id,
        "name": subphase.name,
        "start_date": subphase.start_date,
        "end_date": subphase.end_date,
        "is_milestone": subphase.is_milestone == 1,
        "sort_order": subphase.sort_order,
        "depth": subphase.depth,
        "completion": subphase.completion,
        "status": subphase.status,
        "dependencies": [],
        "staffAssignments": [],
        "children": [],
    }


@router.post("/subphases/{subphase_id}/children")
async def create_child_subphase(
    subphase_id: int,
    data: SubphaseCreate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Add a child subphase to an existing subphase.

    Matches: POST /api/subphases/:subphaseId/children
    """
    # Get parent subphase
    result = await db.execute(select(ProjectSubphase).where(ProjectSubphase.id == subphase_id))
    parent = result.scalar_one_or_none()

    if not parent:
        raise HTTPException(status_code=404, detail="Parent subphase not found")

    # The child belongs to the parent's project; `data.project_id` is ignored.
    project_id = parent.project_id
    await ensure_project_visible(request, db, user, project_id)
    await require_project_editor(db, user, project_id)

    # Check max depth
    new_depth = (parent.depth or 1) + 1
    if new_depth > 10:
        raise HTTPException(status_code=400, detail="Maximum depth of 10 levels reached")

    # Determine sort_order
    if data.order_index is not None:
        # Insert at specific position - shift existing subphases
        await db.execute(
            update(ProjectSubphase)
            .where(
                and_(
                    ProjectSubphase.parent_id == subphase_id,
                    ProjectSubphase.parent_type == "subphase",
                    ProjectSubphase.sort_order >= data.order_index,
                )
            )
            .values(sort_order=ProjectSubphase.sort_order + 1)
        )
        sort_order = data.order_index
    else:
        # Get max sort_order and append
        max_result = await db.execute(
            select(func.max(ProjectSubphase.sort_order)).where(
                and_(
                    ProjectSubphase.parent_id == subphase_id,
                    ProjectSubphase.parent_type == "subphase",
                )
            )
        )
        max_order = max_result.scalar() or 0
        sort_order = max_order + 1

    subphase = ProjectSubphase(
        parent_id=subphase_id,
        parent_type="subphase",
        project_id=project_id,
        name=data.name,
        start_date=data.start_date,
        end_date=data.end_date,
        is_milestone=1 if data.is_milestone else 0,
        depth=new_depth,
        sort_order=sort_order,
        dependencies=json.dumps(data.dependencies) if data.dependencies else None,
    )

    db.add(subphase)
    await db.commit()

    await broadcast_change(
        request=request,
        user=user,
        entity_type="subphase",
        entity_id=subphase.id,
        project_id=subphase.project_id,
        action="create",
        summary=subphase.name,
    )
    await change_notifications.deliver(
        db,
        request,
        user.id,
        change_notifications.card_added_intents(
            user,
            project_id=project_id,
            entity_type="subphase",
            entity_id=subphase.id,
            name=subphase.name,
            start=subphase.start_date,
            end=subphase.end_date,
        ),
    )

    return {
        "id": subphase.id,
        "parent_id": subphase.parent_id,
        "parent_type": subphase.parent_type,
        "project_id": subphase.project_id,
        "name": subphase.name,
        "start_date": subphase.start_date,
        "end_date": subphase.end_date,
        "is_milestone": subphase.is_milestone == 1,
        "sort_order": subphase.sort_order,
        "depth": subphase.depth,
        "completion": subphase.completion,
        "status": subphase.status,
        "dependencies": [],
        "staffAssignments": [],
        "children": [],
    }


@router.put("/subphases/{subphase_id}")
async def update_subphase(
    subphase_id: int,
    data: SubphaseUpdate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Update a subphase.

    Matches: PUT /api/subphases/:id
    """
    result = await db.execute(select(ProjectSubphase).where(ProjectSubphase.id == subphase_id))
    subphase = result.scalar_one_or_none()

    if not subphase:
        raise HTTPException(status_code=404, detail="Subphase not found")

    project_id = subphase.project_id
    await ensure_project_visible(request, db, user, project_id)
    await require_project_editor(db, user, project_id)

    if data.name is not None:
        subphase.name = data.name
    old_dates = (subphase.start_date, subphase.end_date)
    if data.start_date is not None:
        subphase.start_date = data.start_date
    if data.end_date is not None:
        subphase.end_date = data.end_date
    if data.start_date is not None or data.end_date is not None:
        ensure_date_order(subphase.start_date, subphase.end_date)
    if data.is_milestone is not None:
        subphase.is_milestone = 1 if data.is_milestone else 0
    if data.dependencies is not None:
        subphase.dependencies = json.dumps(data.dependencies)
    # Completion first, then status: a request carrying both resolves toward the
    # explicit status. Both go through card_status so the Kanban board agrees.
    # An explicit `"completion": null` (the slider's "clear") resets to 0 % /
    # To Do; an omitted field leaves completion untouched.
    if "completion" in data.model_fields_set:
        apply_completion(subphase, data.completion if data.completion is not None else 0)
    if data.status is not None:
        apply_status(subphase, data.status)
    # Only a move of the start or end notifies (not a rename, dependency,
    # status, completion or milestone change).
    new_dates = (subphase.start_date, subphase.end_date)
    intents = (
        change_notifications.card_moved_intents(
            user,
            project_id=project_id,
            entity_type="subphase",
            entity_id=subphase_id,
            name=subphase.name,
            old=old_dates,
            new=new_dates,
            bookers=await change_notifications.card_bookings(db, "subphase", subphase_id),
        )
        if new_dates != old_dates
        else []
    )
    # Unlinked segments follow the card: translated on a move, clamped on a
    # shrink, moved by weekdays when the drag says so (fit_segments_to_card),
    # in this transaction.
    if new_dates != old_dates:
        await approvals.fit_card_bookings(
            db, "subphase", subphase_id, old_dates, new_dates, weekday_move=data.weekday_move
        )

    await db.commit()

    # Broadcast change to other users
    await broadcast_change(
        request=request,
        user=user,
        entity_type="subphase",
        entity_id=subphase_id,
        project_id=project_id,
        action="update",
    )
    await change_notifications.deliver(db, request, user.id, intents)

    return {"success": True}


@router.delete("/subphases/{subphase_id}")
async def delete_subphase(
    subphase_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Delete a subphase and all its descendants.

    Matches: DELETE /api/subphases/:id
    """
    sp_result = await db.execute(select(ProjectSubphase).where(ProjectSubphase.id == subphase_id))
    target = sp_result.scalar_one_or_none()

    if not target:
        raise HTTPException(status_code=404, detail="Subphase not found")

    project_id = target.project_id
    sp_name = target.name
    await ensure_project_visible(request, db, user, project_id)
    await require_project_editor(db, user, project_id)

    all_ids = [subphase_id] + await collect_descendant_subphase_ids(db, subphase_id, "subphase")
    effects = await approvals.cancel_for_entity(
        db, user, project_id=project_id, subphase_ids=all_ids
    )
    intents = change_notifications.card_deleted_intents(
        user,
        project_id=project_id,
        name=sp_name,
        bookers=await change_notifications.approved_bookers(db, subphase_ids=all_ids),
    )
    await delete_subphases_and_dependents(db, all_ids)

    await db.commit()

    await broadcast_change(
        request=request,
        user=user,
        entity_type="subphase",
        entity_id=subphase_id,
        project_id=project_id,
        action="delete",
        summary=sp_name,
    )
    await approvals.publish(request, user, effects)
    await change_notifications.deliver(db, request, user.id, intents)

    return {"success": True}


@router.put("/subphases/{parent_id}/reorder")
async def reorder_subphases(
    parent_id: int,
    data: SubphaseReorderRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Reorder subphases within a parent.

    Matches: PUT /api/subphases/:parentId/reorder
    """
    # Resolve the project from the parent (404 if missing) before any write,
    # so the permission check covers the whole request.
    if data.parent_type == "phase":
        project_id = await project_id_for_phase(db, parent_id)
    else:
        project_id = await project_id_for_subphase(db, parent_id)
    await ensure_project_visible(request, db, user, project_id)
    await require_project_editor(db, user, project_id)

    for index, subphase_id in enumerate(data.subphase_order):
        await db.execute(
            ProjectSubphase.__table__.update()
            .where(
                and_(
                    ProjectSubphase.id == subphase_id,
                    ProjectSubphase.parent_id == parent_id,
                    ProjectSubphase.parent_type == data.parent_type,
                )
            )
            .values(sort_order=index)
        )

    await db.commit()

    await broadcast_change(
        request=request,
        user=user,
        entity_type="project",
        entity_id=project_id,
        project_id=project_id,
        action="update",
        summary="reordered subphases",
    )

    return {"success": True}
