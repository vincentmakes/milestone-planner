/**
 * Domain Models for Milestone
 * These types mirror the backend Pydantic schemas and existing JS state
 */

// =============================================================================
// CORE ENTITIES
// =============================================================================

export interface Site {
  id: number;
  name: string;
  location?: string;
  city?: string | null;
  country_code?: string | null;
  region_code?: string | null;
  active?: boolean | number;
  last_holiday_fetch?: string;
  created_at?: string;
}

export interface Team {
  id: number;
  site_id: number;
  name: string;
  description?: string | null;
  color: string | null;
  active: boolean;
  /** User ids; every member belongs to the team's site */
  member_ids: number[];
  created_at?: string;
  updated_at?: string;
}

export interface Project {
  id: number;
  name: string;
  site_id: number;
  customer?: string | null;
  pm_id?: number | null;
  pm_name?: string | null;
  sales_pm?: string | null;
  volume?: number | null;
  confirmed: boolean;
  archived: boolean;
  start_date?: string | null;
  end_date?: string | null;
  created_at?: string;
  // Nested relations
  phases: Phase[];
  staffAssignments: StaffAssignment[];
  equipmentAssignments: EquipmentAssignment[];
  /**
   * Inline tag refs as the project endpoints return them. Can be stale (What-If,
   * a teammate renaming/recolouring a tag): resolve name/colour/group through
   * appStore.tags by id (utils/tags.ts), never from these fields.
   */
  tags?: ProjectTagRef[];
  /** Teams of the project's site the project belongs to */
  team_ids?: number[];
  /**
   * Values of the project fields, keyed by field id (transformProject turns
   * the JSON string keys into numbers). A field without a value is absent.
   * Item ids, like tag ids, are resolved through appStore.projectFields.
   */
  field_values?: Record<number, ProjectFieldValue>;
}

/** Shape of `project.tags[]` in project responses. */
export type ProjectTagRef = Pick<Tag, 'id' | 'name' | 'color'>;

/**
 * Project tag. Tags are tenant-wide but may be limited to some sites
 * (`all_sites: false` + `site_ids`) and, per site, to some teams.
 * Snake_case straight from the API, like Equipment.
 */
export interface Tag {
  id: number;
  name: string;
  color: string;
  all_sites: boolean;
  site_ids: number[];
  sort_order: number;
  /** Teams the tag is restricted to (flat across sites; empty = no restriction) */
  team_ids?: number[];
}

/** Kinds of project field. `select` / `multiselect` are the dropdown fields with items. */
export type ProjectFieldType = 'text' | 'number' | 'toggle' | 'select' | 'multiselect';

/**
 * An item of a dropdown project field. Scoped like a tag: `all_sites`, or
 * the sites in `site_ids`; per site optionally limited to some teams.
 */
export interface ProjectFieldOption {
  id: number;
  name: string;
  color: string;
  sort_order: number;
  all_sites: boolean;
  site_ids: number[];
  /** Teams the item is restricted to (flat across sites; empty = no restriction) */
  team_ids: number[];
}

/** A project field defined in Settings → Project fields (instance-wide). */
export interface ProjectField {
  id: number;
  name: string;
  /** Fixed at creation */
  field_type: ProjectFieldType;
  sort_order: number;
  /**
   * A number field's decimals (0-3): new values are rounded half-up to it on
   * write, stored ones are shown rounded. null / absent = as typed (and on
   * every other type).
   */
  decimals?: number | null;
  /** Items in display order; empty for text, number and toggle fields */
  options: ProjectFieldOption[];
}

/**
 * A project's value for one field, as the API carries it: text = string,
 * number = number, toggle = boolean, select = item id, multiselect = item
 * ids in item order. `null` (or `""` / `[]`) clears a field on a write.
 */
export type ProjectFieldValue = string | number | boolean | number[] | null;

/**
 * Kanban column. Kept in sync with `completion` by utils/kanbanCards.ts,
 * which mirrors app/services/card_status.py on the backend.
 */
export type CardStatus = 'todo' | 'in_progress' | 'blocked' | 'done';

export interface Phase {
  id: number;
  project_id: number;
  name: string;
  start_date: string;
  end_date: string;
  color: string;
  order_index: number;
  completion?: number | null;
  status: CardStatus;
  is_milestone?: boolean;
  dependencies: Dependency[];
  // Nested relations
  children: Subphase[];
  staffAssignments: StaffAssignment[];
  equipmentAssignments: EquipmentAssignment[];
}

export interface Subphase {
  id: number;
  project_id: number;
  parent_phase_id: number | null;
  parent_subphase_id: number | null;
  name: string;
  start_date: string;
  end_date: string;
  color: string;
  order_index: number;
  completion?: number | null;
  status: CardStatus;
  is_milestone?: boolean;
  dependencies: Dependency[];
  // Recursive children
  children: Subphase[];
  staffAssignments: StaffAssignment[];
  equipmentAssignments: EquipmentAssignment[];
}

export interface Dependency {
  id: number;        // Predecessor phase/subphase ID
  type: DependencyType;
  lag?: number;      // Lag in days (positive = lag, negative = lead)
  /**
   * Kind of the predecessor. Phase and subphase ids come from separate
   * sequences, so `id` alone is ambiguous. Written on every new link;
   * legacy entries without it resolve phase-first.
   */
  entity?: 'phase' | 'subphase';
}

export type DependencyType = 'FS' | 'FF' | 'SS' | 'SF';

// Helper type for rendering dependencies
export interface DependencyLink {
  id: string;                    // Unique key for React
  fromId: number;                // Predecessor ID
  fromType: 'phase' | 'subphase';
  toId: number;                  // Successor ID
  toType: 'phase' | 'subphase';
  type: DependencyType;
  lag: number;
  projectId: number;
}

// =============================================================================
// RESOURCES
// =============================================================================

export interface Skill {
  id: number;
  name: string;
  color: string;
  description?: string;
}

export interface Staff {
  id: number;
  name: string;
  email?: string;
  role?: string;  // job_title
  site_id: number;
  active: boolean;
  max_capacity?: number;  // Max work capacity % (e.g., 80 for part-time), defaults to 100
  skills?: Skill[];  // Staff skills
  /** Teams of this user on this row's site */
  team_ids?: number[];
}

export interface Equipment {
  id: number;
  name: string;
  type: string;
  /** Site of this row (GET /equipment returns one row per equipment-site pair) */
  site_id: number;
  /** All sites the equipment is available on */
  site_ids?: number[];
  /** Names of site_ids, same order (sent by /equipment/all) */
  site_names?: string[];
  active: boolean;
  /** Teams the equipment is restricted to, flat across the equipment's sites */
  team_ids?: number[];
  /** Names of team_ids, same order */
  team_names?: string[];
}

// =============================================================================
// ASSIGNMENTS
// =============================================================================

export interface StaffAssignment {
  id: number;
  staff_id: number;
  staff_name?: string;
  project_id?: number | null;
  phase_id?: number | null;
  subphase_id?: number | null;
  allocation: number;
  /**
   * Effective dates: project-level rows hold their own; a phase / subphase
   * row holds its own when unlinked, else (linked) the card's dates.
   */
  start_date: string;
  end_date: string;
  /**
   * Phase / subphase rows: true = follows the card's dates (no dates of its
   * own), false = an unlinked segment with its own dates inside the card
   * (`utils/bookingSegments.ts`). Project-level rows: false. Rows built
   * locally may omit it (read as linked on a card).
   */
  linked?: boolean;
  /**
   * 'pending' = an own booking awaiting approval (a real row, excluded from
   * capacity until approved); absent on older servers = approved.
   */
  approval_status?: 'approved' | 'pending';
  /**
   * The open approval request on the row: its pending create, or a pending
   * change / removal of an approved row (the row keeps its current values
   * until the request is decided). null when nothing awaits a decision.
   */
  approval?: AssignmentApproval | null;
}

/** The booking values a request asks for, or the row held when it was filed. */
export interface BookingValues {
  allocation?: number;
  /**
   * `YYYY-MM-DD`: project-level rows, and unlinked phase / subphase segments;
   * both `null` = a relink (the booking follows its card again).
   */
  start_date?: string | null;
  end_date?: string | null;
}

/** The open approval request on a staff assignment (its `approval` field). */
export interface AssignmentApproval {
  request_id: number;
  /** The own-booking key: assignments.self_create | self_update | self_remove */
  action: string;
  requester_id: number;
  requested: BookingValues | null;
  previous: BookingValues | null;
  created_at: string | null;
  /** Whether the signed-in user may approve or reject it */
  can_decide: boolean;
}

export type ApprovalRequestStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'superseded'
  | 'expired';

/** One approval request (GET /api/approval-requests). */
export interface ApprovalRequest {
  id: number;
  action: string;
  status: ApprovalRequestStatus;
  close_reason: string | null;
  requester_id: number;
  requester_name: string | null;
  project_id: number;
  project_name: string | null;
  level: StaffAssignmentLevel;
  target_id: number;
  target_name: string | null;
  assignment_id: number | null;
  requested: BookingValues | null;
  previous: BookingValues | null;
  note: string | null;
  decided_by: number | null;
  decided_by_name: string | null;
  decided_at: string | null;
  decision_note: string | null;
  superseded_by_id: number | null;
  created_at: string | null;
  updated_at: string | null;
  can_decide: boolean;
}

/** The outcome of approve / reject / cancel. */
export interface ApprovalDecisionResult {
  success: boolean;
  id: number;
  status: ApprovalRequestStatus;
}

/**
 * The 202 body of a self-booking write that needs approval: a request was
 * filed instead (`id` = the pending row for a create, the existing row
 * otherwise).
 */
export interface PendingBookingResponse {
  success: boolean;
  pending: true;
  request_id: number;
  id: number;
}

/** The route family of a staff assignment: ids are unique per level only. */
export type StaffAssignmentLevel = 'project' | 'phase' | 'subphase';

export interface EquipmentAssignment {
  id: number;
  equipment_id: number;
  equipment_name?: string;
  project_id?: number | null;
  phase_id?: number | null;
  subphase_id?: number | null;
  start_date: string;
  end_date: string;
  /** The booking's optional note (null when none) */
  note?: string | null;
}

// =============================================================================
// USER & AUTH
// =============================================================================

export interface User {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  name: string; // Computed: first_name + last_name
  job_title?: string;  // Job role/title
  /** The role's key (system roles admin/superuser/user, or a custom role) */
  role: UserRole;
  /** The role's display name */
  role_name?: string;
  max_capacity?: number;  // Max work capacity % (e.g., 80 for part-time), defaults to 100
  active: boolean;
  /**
   * Bookable as a resource: listed in the Staff panel and bookable on
   * projects. Off = new bookings of the person are refused (400); existing
   * ones stay.
   */
  is_resource: boolean;
  site_ids: number[];
  skills?: Skill[];  // User's skills
  /** Teams the user belongs to, across all their sites */
  team_ids?: number[];
  /** Names of team_ids, same order */
  team_names?: string[];
  /**
   * The signed-in user only (/auth/me), absent on user-list rows: the keys the
   * role allows outright (the admin role: every key). Gate with
   * `can()` / `useHasPermission()` from utils/permissions and hooks/useCan,
   * never with the role key.
   */
  permissions?: string[];
  /** The signed-in user only: own-booking keys the role holds in approval mode */
  approval_required?: string[];
  /** The signed-in user only: `sites.view_all` (every active site is visible) */
  can_see_all_sites?: boolean;
}

/** A role key: one of SYSTEM_ROLE_KEYS or a custom role's key */
export type UserRole = string;

/** The system roles, never deletable; `admin` always holds every permission. */
export const SYSTEM_ROLE_KEYS = ['admin', 'superuser', 'user'] as const;

/** How a role holds a permission; a key missing from a matrix is denied. */
export type PermissionMode = 'allow' | 'approval';

/** A role's matrix: permission key → mode (keys left out are denied). */
export type PermissionMatrix = Record<string, PermissionMode>;

/** A role (GET /api/roles): system (admin/superuser/user) or custom. */
export interface Role {
  id: number;
  /** Immutable key, stored on users.role */
  key: UserRole;
  name: string;
  description?: string | null;
  /** System roles cannot be deleted; the admin role cannot be edited at all */
  is_system: boolean;
  sort_order: number;
  /** Effective modes: the admin role lists every key as allow */
  permissions: PermissionMatrix;
  /** Users (active or not) holding the role */
  user_count: number;
}

export interface CreateRoleRequest {
  key: string;
  name: string;
  description?: string | null;
  permissions: PermissionMatrix;
}

export interface UpdateRoleRequest {
  name?: string;
  /** An explicit null clears the description */
  description?: string | null;
  /** Replaces the whole matrix */
  permissions?: PermissionMatrix;
}

/** One catalogue entry (GET /api/permissions), as the role matrix shows it. */
export interface PermissionInfo {
  key: string;
  label: string;
  description: string;
  /** May be held in approval mode (the own-booking keys) */
  approvable: boolean;
  /** Fixed for every role (projects.view always allow, roles.manage admin only) */
  locked: boolean;
  /** Shipped mode per editable system role (null = deny) */
  defaults: Record<string, PermissionMode | null>;
}

export interface PermissionGroup {
  name: string;
  permissions: PermissionInfo[];
}

export interface PermissionCatalogue {
  groups: PermissionGroup[];
  pm_bundle: string[];
}

/** Who approves one approvable action (admins always may). */
export interface ApprovalPolicy {
  action: string;
  label: string;
  /** The project's manager may approve */
  pm_approves: boolean;
  /** Holders of these roles may approve */
  role_ids: number[];
}

export interface UpdateApprovalPolicyRequest {
  pm_approves: boolean;
  role_ids: number[];
}

export interface AuthResponse {
  user: User;
  message?: string;
}

// =============================================================================
// TIME OFF & HOLIDAYS
// =============================================================================

export interface Vacation {
  id: number;
  staff_id: number;
  staff_name?: string;
  start_date: string;
  end_date: string;
  description?: string;
  /** Absence type; null/undefined is treated as an unavailable absence */
  absence_type_id?: number | null;
  /** Whether the current user may edit/delete this entry (server-computed) */
  canEdit?: boolean;
  created_at?: string;
}

/**
 * Tenant-wide absence category (Holidays, Home Office, Illness, ...).
 * Only types with counts_as_unavailable reduce a person's capacity.
 */
export interface AbsenceType {
  id: number;
  name: string;
  color: string;
  counts_as_unavailable: boolean;
  sort_order: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface BankHoliday {
  id: number;
  site_id: number;
  date: string;
  end_date?: string | null;
  name: string;
  is_custom: boolean;
  year?: number;
}

export interface CompanyEvent {
  id: number;
  /** First linked site (legacy single-site field, kept for compatibility) */
  site_id: number;
  /** All sites the event applies to */
  site_ids?: number[];
  date: string;
  end_date?: string | null;
  name: string;
  color?: string | null;
  /** Site closure: staff on the event's sites are unavailable for its dates */
  counts_as_unavailable?: boolean;
  /** Teams the event is restricted to (flat across sites; empty = whole sites) */
  team_ids?: number[];
}

export interface EquipmentBlock {
  id: number;
  equipment_id: number;
  equipment_name?: string;
  start_date: string;
  end_date: string;
  reason: string;
  description: string;
}

// =============================================================================
// SETTINGS & CONFIGURATION
// =============================================================================

export interface PredefinedPhase {
  id: number;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at?: string;
}

export interface SSOConfig {
  enabled: boolean;
  client_id?: string;
  tenant_id?: string;
  redirect_uri?: string;
}

/**
 * Instance settings (GET /api/settings, written with settings.general).
 * The admin defaults and feature switches always arrive (the backend fills a
 * missing row with its default); the readers in utils/instanceSettings.ts
 * parse them.
 */
export interface InstanceSettings {
  instance_title?: string;
  instance_name?: string;
  /** `false` hides the Saturday and Sunday columns of the timelines (display only) */
  show_weekends?: string;
  /** `none` / `staff` / `equipment`: the overview panel the Gantt opens with */
  gantt_default_panel?: string;
  /** Compact JSON array of skill ids: the Staff panel's initial skill filter */
  staff_panel_default_skills?: string;
  /** Compact JSON array of type names: the Equipment panel's initial type filter */
  equipment_panel_default_types?: string;
  /** `false` turns the Kanban board off for everyone */
  kanban_enabled?: string;
  /** `false` turns the Nager bank-holiday import off */
  nager_enabled?: string;
  /** `false`: a new project starts with no predefined phase selected */
  new_project_preselect_phases?: string;
  /** `false` hides the completion (%) badges on the Gantt rows */
  gantt_completion_badges?: string;
  /** Compact JSON object: custom labels of the built-in project fields (customer, sales_pm, volume, confirmed) */
  project_field_labels?: string;
  /** Compact JSON array of the hidden built-in project fields (customer, sales_pm, volume) */
  project_fields_hidden?: string;
  /** Decimals the built-in Volume keeps: `any` (as typed) or `0`–`3` */
  volume_decimals?: string;
  /**
   * Compact JSON array: the rows of the Gantt's Shift-hover project details --
   * built-in row keys (utils/instanceSettings.ts `PROJECT_TOOLTIP_ROWS`) then
   * custom project field ids
   */
  project_tooltip_rows?: string;
  /** Where Help in the user menu opens: an http(s) address, stored and opened as entered (read it with `helpAddress`) */
  help_url?: string;
  /** Days the audit log keeps its rows, `"0"` – `"3650"` (`"0"` = indefinitely; 2.4.0) */
  audit_log_retention_days?: string;
  /**
   * `true`: Saturdays and Sundays are working days in the dashboards, capacity
   * and availability (2.5.0; off by default -- not a switch, read it with
   * `selectWeekendsWorking`)
   */
  weekend_working_days?: string;
  [key: string]: string | undefined;
}

// =============================================================================
// VIEW & UI TYPES
// =============================================================================

export type ViewMode = 'week' | 'month' | 'quarter' | 'year';

export type CurrentView =
  | 'gantt'
  | 'kanban'
  | 'work'
  | 'dashboards'
  | 'staff'
  | 'equipment'
  | 'crosssite'
  | 'archived';

export type ResourceTab = 'staff' | 'equipment';

// =============================================================================
// GANTT SPECIFIC TYPES
// =============================================================================

export interface TimelineCell {
  date: Date;
  label: string;
  isToday: boolean;
  isWeekend: boolean;
  isBankHoliday: boolean;
  isCustomHoliday: boolean;  // Keep for backwards compat, but both will be orange
  bankHolidayName?: string | null;
  isCompanyEvent: boolean;
  companyEventName?: string | null;
  dayOfWeek: number;
  periodOffset: number;
  isFirstOfWeek?: boolean;
  isFirstOfMonth?: boolean;
  weekLabel?: string | null;
  monthLabel?: string | null;
  weekNumber?: number;
}

export interface BarPosition {
  left: number;
  width: number;
}

export interface DragState {
  isDragging: boolean;
  dragType: 'phase' | 'subphase' | null;
  dragItemId: number | null;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  daysDelta: number;
}

export interface ResizeState {
  isResizing: boolean;
  edge: 'left' | 'right' | null;
  itemId: number | null;
  itemType: 'phase' | 'subphase' | null;
  startX: number;
  daysDelta: number;
}

export interface LinkingState {
  isLinking: boolean;
  linkType: 'phase' | 'subphase';
  fromId: number | null;
  fromProjectId: number | null;
}

// =============================================================================
// API REQUEST/RESPONSE TYPES
// =============================================================================

export interface ApiError {
  error: string;
  detail?: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  per_page: number;
}

export interface CreateProjectRequest {
  name: string;
  site_id: number;
  customer?: string | null;
  pm_id?: number | null;
  sales_pm?: string | null;
  volume?: number | null;
  confirmed?: boolean;
  start_date?: string | null;
  end_date?: string | null;
  tag_ids?: number[];
  team_ids?: number[];
  /** Only the fields given change; `null` / `[]` clears one */
  field_values?: Record<number, ProjectFieldValue>;
}

export interface UpdateProjectRequest extends Partial<CreateProjectRequest> {
  archived?: boolean;
}

export interface CreateTeamRequest {
  site_id: number;
  name: string;
  description?: string | null;
  color?: string | null;
  active?: boolean;
  member_ids?: number[];
}

/** A team cannot move to another site. */
export type UpdateTeamRequest = Partial<Omit<CreateTeamRequest, 'site_id'>>;

export interface CreatePhaseRequest {
  name: string;
  start_date: string;
  end_date: string;
  color: string;
  order_index?: number;
  dependencies?: Dependency[];
  completion?: number | null;
  is_milestone?: boolean;
}

export interface UpdatePhaseRequest extends Partial<CreatePhaseRequest> {
  dependencies?: Dependency[];
  completion?: number | null;
  is_milestone?: boolean;
  /**
   * The dates were dragged on a Gantt whose weekends are hidden: the phase
   * moved by whole weekdays, and the server moves its unlinked booking
   * segments the same way (`fit_segments_to_card`). Only the drag sets it.
   */
  weekday_move?: boolean;
}

export interface CreateSubphaseRequest {
  name: string;
  parent_phase_id?: number | null;
  parent_subphase_id?: number | null;
  start_date: string;
  end_date: string;
  color: string;
  order_index?: number;
  dependencies?: Dependency[];
  completion?: number | null;
  is_milestone?: boolean;
}

export interface UpdateSubphaseRequest extends Partial<CreateSubphaseRequest> {
  /** As on `UpdatePhaseRequest`: a drag with the weekends hidden. */
  weekday_move?: boolean;
}

export interface CreateStaffAssignmentRequest {
  staff_id: number;
  phase_id?: number | null;
  subphase_id?: number | null;
  allocation: number;
  /**
   * Required at project level. On a phase / subphase, both dates make an
   * unlinked segment (within the card); leave both out for a linked booking.
   */
  start_date?: string;
  end_date?: string;
  /**
   * Optional, sent only when not blank (≤ 4000, `@[Name](id)` mentions). A
   * direct booking posts it to the booking's comment thread (needs
   * `kanban.comment`); a request (202) carries it as its note to the
   * approvers, added to the thread once approved.
   */
  comment?: string;
  /**
   * Phase / subphase only, without dates: a first booking takes the card's
   * current dates as its own (unpinned) instead of following the card; a
   * second one is placed by the server as usual. With dates the server
   * answers 422. The resource-panel drop sends it.
   */
  unpinned?: boolean;
}

/**
 * PUT body of a staff assignment. Project level: allocation and dates. Phase /
 * subphase level: `allocation` alone keeps the dates; both dates (within the
 * card) make or move a segment; both `null` relink it (dates left out =
 * unchanged, one date alone = 422).
 */
export interface UpdateStaffAssignmentRequest {
  allocation?: number;
  start_date?: string | null;
  end_date?: string | null;
}

/** Equipment is always booked on the project (there is no phase / subphase route). */
export interface CreateEquipmentAssignmentRequest {
  equipment_id: number;
  start_date: string;
  end_date: string;
  /** Optional (≤ 2000). On an update, `""` clears it and leaving it out keeps it. */
  note?: string;
}

/** Result of a bulk calendar import (vacations, holidays, company events) */
export interface CalendarImportResult {
  created: number;
  skipped: number;
  /** Company events only: existing events that gained a site link */
  linked?: number;
}

export interface CreateVacationRequest {
  staff_id: number;
  start_date: string;
  end_date: string;
  description?: string;
  absence_type_id?: number | null;
}

export interface CreateEquipmentBlockRequest {
  equipment_id: number;
  start_date: string;
  end_date: string;
  reason?: string;
  description?: string;
}

export interface CreateUserRequest {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  job_title?: string;
  role: UserRole;
  max_capacity?: number;  // Max work capacity % (default 100)
  /** Bookable as a resource; omitted = every role but admin */
  is_resource?: boolean;
  site_ids: number[];
  skill_ids?: number[];
}

export interface UpdateUserRequest {
  email?: string;
  password?: string;
  first_name?: string;
  last_name?: string;
  job_title?: string;
  role?: UserRole;
  max_capacity?: number;  // Max work capacity %
  active?: boolean;
  /** Bookable as a resource */
  is_resource?: boolean;
  site_ids?: number[];
  skill_ids?: number[];
}

// =============================================================================
// CUSTOM COLUMNS
// =============================================================================

export type CustomColumnType = 'text' | 'boolean' | 'list';
export type CustomColumnEntityType = 'project' | 'phase' | 'subphase';

export interface CustomColumn {
  id: number;
  name: string;
  column_type: CustomColumnType;
  list_options: string[] | null;
  site_id: number | null;  // null = global (all sites)
  display_order: number;
  width: number;
  created_at: string;
  updated_at: string;
}

export interface CustomColumnValue {
  columnId: number;
  entityType: CustomColumnEntityType;
  entityId: number;
  value: string | null;
}

// Key format for values map: "{columnId}-{entityType}-{entityId}"
export type CustomColumnValuesMap = Record<string, string | null>;

// =============================================================================
// NOTIFICATIONS
// =============================================================================

export type NotificationType =
  | 'assigned'
  | 'comment'
  | 'mention'
  | 'status_change'
  /** A booking request the user may decide (entity: the approval request) */
  | 'approval_requested'
  /** The user's own request was approved, rejected or expired */
  | 'approval_decided'
  /**
   * Someone else added, changed or removed the user's booking (entity: the
   * card or the project; none, and no project, when the project was deleted)
   */
  | 'assignment_changed'
  /** Someone else changed a project the user manages (same entities) */
  | 'project_changed'
  /** Derived in the browser from card end dates; never stored server-side. */
  | 'due_soon'
  | 'overdue';

export interface AppNotification {
  id: number;
  type: NotificationType;
  actor_id?: number | null;
  actor_name?: string | null;
  entity_type?: 'phase' | 'subphase' | 'project' | 'approval_request' | null;
  entity_id?: number | null;
  project_id?: number | null;
  title: string;
  body?: string | null;
  read_at?: string | null;
  created_at: string;
  /**
   * 'derived' notifications are computed client-side from loaded project data
   * and are dismissed into localStorage rather than marked read on the server.
   */
  source?: 'server' | 'derived';
}

// =============================================================================
// DASHBOARDS (2.3.0)
// =============================================================================
// Snake_case on both sides, like the API (api/endpoints/dashboards.ts). The
// metric-query spec mirrors app/schemas/dashboard.py; the measure → dimension
// matrix lives in utils/metrics.ts (asserted against shared/metric-matrix.json).

/** The widget kinds, in the server's order (`DASHBOARD_WIDGET_KINDS`). */
export type WidgetKind = 'kpi' | 'bar' | 'line' | 'pie' | 'table' | 'gauge' | 'heatmap' | 'treemap' | 'sankey';

/**
 * Who sees a dashboard: its owner (and admins), the targets of `shared`
 * (roles, sites, teams, people — any match grants view access) or everyone
 * who can open the Dashboards view.
 */
export type DashboardVisibility = 'private' | 'shared' | 'everyone';

export type Measure =
  | 'booked_days'
  | 'booked_weeks'
  | 'booking_count'
  | 'people_booked'
  | 'project_count'
  | 'project_weeks'
  | 'project_volume'
  | 'phase_count'
  | 'phase_weeks'
  | 'phases_due'
  | 'phases_overdue'
  | 'capacity_days'
  | 'capacity_weeks'
  | 'available_days'
  | 'utilisation'
  | 'people_over_capacity'
  | 'equipment_booked_days'
  | 'equipment_booking_count'
  | 'equipment_booked'
  | 'equipment_utilisation';

/** The fact families of the measures, in the order the builder groups them. */
export type MeasureFamily = 'booking' | 'project' | 'phase' | 'capacity' | 'equipment';

export type DimensionKind =
  | 'site'
  | 'team'
  | 'project_team'
  | 'person'
  | 'project'
  | 'project_manager'
  | 'customer'
  | 'confirmed'
  | 'tag'
  | 'phase_type'
  | 'status'
  | 'equipment'
  | 'equipment_type'
  | 'field'
  | 'period';

export type Grain = 'year' | 'quarter' | 'month' | 'week';

export type RelativePeriod =
  | 'this_year'
  | 'last_year'
  | 'next_year'
  | 'this_quarter'
  | 'last_quarter'
  | 'next_quarter'
  | 'this_month'
  | 'last_month'
  | 'next_month'
  | 'last_12_months'
  | 'next_12_months'
  | 'all';

/**
 * Units of a result: the measure's, or `percent` when the query asks a
 * percentage; `number` is a calculated widget's plain ratio (no unit word).
 */
export type MetricUnit =
  | 'days'
  | 'weeks'
  | 'count'
  | 'people'
  | 'projects'
  | 'phases'
  | 'volume'
  | 'equipment'
  | 'percent'
  | 'number';

export type MetricDimension =
  | { kind: Exclude<DimensionKind, 'field' | 'period'> }
  | { kind: 'field'; field_id: number }
  | { kind: 'period'; grain: Grain };

/** A relative period, or an absolute one (`YYYY-MM-DD`, ≤ five years). */
export type MetricPeriod = { relative: RelativePeriod } | { from: string; to: string };

export interface MetricFilters {
  site_ids?: number[] | null;
  /** The booked person's teams */
  team_ids?: number[] | null;
  /** The project's teams */
  project_team_ids?: number[] | null;
  person_ids?: number[] | null;
  project_ids?: number[] | null;
  project_manager_ids?: number[] | null;
  tag_ids?: number[] | null;
  confirmed?: boolean | null;
  /** Field id (as a JSON key) → item ids */
  field_options?: Record<string, number[]> | null;
  archived?: 'exclude' | 'include' | 'only';
  period?: MetricPeriod;
  equipment_ids?: number[] | null;
  /** Exact equipment type names (case-sensitive) */
  equipment_types?: string[] | null;
  /** Phase measures: milestones counted too (`include`, the default, is never stored), only, or left out */
  milestones?: 'include' | 'only' | 'exclude';
  /** Projects with a customer (`true`), without one (`false`), or any (absent) */
  has_customer?: boolean | null;
}

/** One named term of a calculated widget: a summed or counted measure with its own filters. */
export interface MetricTerm {
  /** A lowercase word (`a`, `customer_weeks`), used in the formula */
  name: string;
  measure: Measure;
  /** Its filters; the widget's period applies to every term */
  filters?: Omit<MetricFilters, 'period'>;
  /** Not split by the dimensions other than the period (its whole-scope value in every row) */
  total?: boolean;
}

/** A calculated widget: named terms combined by a formula (`a / (b * 70%)`). */
export interface MetricFormula {
  expression: string;
  terms: MetricTerm[];
  /** A percentage (× 100, the default) or a plain number */
  result?: 'percent' | 'number';
}

export interface MetricQuery {
  measure: Measure;
  dimensions?: MetricDimension[];
  filters?: MetricFilters;
  percent_of?: 'total' | 'first_dimension' | null;
  top_n?: number | null;
  /** A calculated widget: named terms combined by a formula */
  formula?: MetricFormula | null;
}

/** One dimension value of a row: `key` true/false (confirmed, toggles), an id, a text, a period key, `null` (empty bucket) or `"__other__"`. */
export interface MetricKey {
  key: string | number | boolean | null;
  label: string;
  color?: string | null;
}

export interface MetricRow {
  keys: MetricKey[];
  /** `null` for a ratio over nothing (utilisation of a booked week with no capacity) */
  value: number | null;
}

export interface MetricResult {
  unit: MetricUnit;
  dimensions: { kind: DimensionKind; label: string }[];
  rows: MetricRow[];
  /** `null` like a row value (a ratio over nothing) */
  total: number | null;
  /** The `all` period was cut to five years */
  truncated: boolean;
  /** Stale ids dropped from the filters ("Team 14 no longer exists") */
  warnings: string[];
  /** Set when a fact really counted in several values of a multi-valued dimension */
  note?: string | null;
  /** The resolved period (`YYYY-MM-DD`) */
  period?: { from: string; to: string };
  /** A calculated widget: each term's total over the period */
  terms?: { name: string; value: number | null; unit: MetricUnit }[];
}

/** A widget whose query failed on `/data` (deleted field, missing permission, invalid spec). */
export interface MetricError {
  error: string;
}

export interface WidgetOptions {
  stacked?: boolean | null;
  percent?: boolean | null;
  orientation?: 'horizontal' | 'vertical' | null;
  number_format?: 'integer' | 'decimal' | 'percent' | null;
  show_legend?: boolean | null;
  /** The KPI's bucket when `percent_of` is set: a dimension value's key */
  kpi_bucket?: boolean | number | string | null;
  /** The gauge's or KPI's target, in the result's unit (≥ 0): green below it, then amber, then red */
  target?: number | null;
  /** Show the value as a percentage of `target` (kept only with a target above 0) */
  percent_of_target?: boolean | null;
  /** A gauge's target is a goal to reach: red below 85 % of it, amber up to it, green from it (target above 0 only) */
  target_is_goal?: boolean | null;
}

export interface GridPosition {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Grid position per breakpoint (`lg` 12 columns, `md` 8, `sm` 4). */
export interface WidgetLayout {
  lg: GridPosition;
  md: GridPosition;
  sm: GridPosition;
}

export interface DashboardWidget {
  id: number;
  kind: WidgetKind;
  title: string;
  query: MetricQuery;
  options: WidgetOptions;
  layout: WidgetLayout;
  sort_order: number;
}

/** A sharing target with its name resolved by the server. */
export interface SharedTarget {
  id: number;
  name: string;
}

/** Whom a `shared` dashboard is shared with, names resolved (each list by name). */
export interface SharedWith {
  roles: SharedTarget[];
  sites: SharedTarget[];
  teams: (SharedTarget & { site_name: string })[];
  users: SharedTarget[];
}

/** A person a dashboard can be shared with (`GET /dashboards/shareable-users`). */
export interface ShareableUser {
  id: number;
  name: string;
  job_title: string | null;
  /** Their sites among the caller's visible sites, by name */
  site_names: string[];
}

export interface DashboardSummary {
  id: number;
  name: string;
  description: string | null;
  visibility: DashboardVisibility;
  /** The `shared` targets, ascending ids (all empty unless `shared`) */
  role_ids: number[];
  site_ids: number[];
  team_ids: number[];
  user_ids: number[];
  shared_with: SharedWith;
  owner_id: number | null;
  owner_name: string | null;
  is_default: boolean;
  widget_count: number;
  can_edit: boolean;
  updated_at: string;
}

export interface Dashboard extends DashboardSummary {
  widgets: DashboardWidget[];
}

/** A widget as sent in a save (ids are reassigned by the server). */
export type DashboardWidgetDraft = Omit<DashboardWidget, 'id' | 'sort_order'> & {
  id?: number;
  sort_order?: number;
};

/**
 * The body of a create / update. `widgets` omitted on a PUT keeps them, and
 * so does a PUT without the visibility and the four target lists keep the
 * sharing (only Share... sends them; a POST without `visibility` is private).
 */
export interface DashboardDraft {
  id?: number;
  name: string;
  description?: string | null;
  visibility?: DashboardVisibility;
  role_ids?: number[];
  site_ids?: number[];
  team_ids?: number[];
  user_ids?: number[];
  widgets?: DashboardWidgetDraft[];
  /** POST only: copy this dashboard's widgets */
  source_id?: number;
}

export interface DashboardData {
  widgets: Record<string, MetricResult | MetricError>;
  loaded_at: string;
}

// =============================================================================
// AUDIT LOG (2.4.0)
// =============================================================================
// GET /api/audit-log (system.audit_log): instance-wide, newest first, read-only.

/** The four families of `audit_log.category` */
export type AuditCategory = 'auth' | 'admin' | 'access' | 'change';

export type AuditOutcome = 'success' | 'failure';

/** One field's change; a long value is `{changed: true, length}`, a credential `"***"` */
export interface AuditLogChange {
  old: unknown;
  new: unknown;
}

/** At most these four keys (`app/services/audit_log.py`'s contract) */
export interface AuditLogDetails {
  /** A reason code (`bad_password`, `throttled`, …) */
  reason?: string;
  changes?: Record<string, AuditLogChange>;
  /** A list of flat objects */
  items?: Record<string, unknown>[];
  /** A flat object */
  context?: Record<string, unknown>;
}

export interface AuditLogEntry {
  id: number;
  /** UTC timestamp, `toISOString()` form */
  created_at: string;
  category: AuditCategory;
  /** Dotted, past-tense key (`auth.login.failed`, `admin.user.updated`, `project.created`) */
  action: string;
  outcome: AuditOutcome;
  /** Null once the actor is deleted (the email and name are snapshots) */
  actor_user_id: number | null;
  actor_email: string | null;
  actor_name: string | null;
  /** The account the event is about (a sign-in's email) */
  subject_email: string | null;
  target_type: string | null;
  /** Always text (a role's key, a setting's key or a numeric id) */
  target_id: string | null;
  target_label: string | null;
  project_id: number | null;
  /** Null once the project is gone */
  project_name: string | null;
  ip: string | null;
  user_agent: string | null;
  /** `web` | `system` */
  origin: string;
  details: AuditLogDetails | null;
}

export interface AuditLogPage {
  items: AuditLogEntry[];
  total: number;
  page: number;
  page_size: number;
}
