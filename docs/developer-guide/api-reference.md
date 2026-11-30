# API Reference

!!! note "Route gates and side effects"
    This page documents request and response shapes for API users. The permission gate, visible-site scoping and side effects (broadcasts, notifications, approval 202s, validation rules) of every route are documented in [Route auth gates and side effects](routes.md) — update both when a route changes.

## Interactive Documentation

When the application is running, interactive API documentation is available at:

- **Swagger UI**: [http://localhost:8485/api/docs](http://localhost:8485/api/docs)

## Authentication

All API endpoints require authentication via session cookie, except the public ones: `/health` (and `/api/health`), `/api/auth/*` (login, logout, `me` and the SSO sign-in routes), every `GET` under `/api/settings` (`/api/settings`, `/api/settings/{key}`, `/api/settings/sso` — so never store a secret in the settings table) and `GET /api/sso/config` (the public SSO details the login page needs). Every authenticated request re-checks the account's live `active` flag, its role and the role's permissions; a deactivated, deleted or demoted user's sessions are destroyed and further requests get `401`, and an edit of a role's permissions applies on its holders' next request.

`GET /api/auth/me` (and the login response) carry the user's `roleName`, `permissions` (the keys the role allows; an administrator gets every key), `approvalRequired` (the own-booking keys in approval mode), `canSeeAllSites` and `isResource` (whether the user is bookable as a resource). Clients gate their UI on these — never on the role key.

The interactive docs (`/api/docs`, `/api/redoc`, `/api/openapi.json`) require a signed-in tenant user whose role holds `system.api_docs` (administrators by default); in multi-tenant mode open them under the workspace URL (`/t/{slug}/api/docs`).

### Login

```
POST /api/auth/login
Content-Type: application/json

{
    "email": "user@example.com",
    "password": "password"
}
```

Failed logins are throttled: after **10 failures within 15 minutes** for the same `(workspace, client IP, e-mail)` further attempts return `429 Too Many Requests` with a `Retry-After` header, without checking the password. A success clears the counter. A second window caps a *public* client IP at **100 failures per 15 minutes** across all e-mails and scopes (not cleared by a success; private, loopback and CGNAT addresses are exempt because a proxy or NAT may share them). The client IP is `request.client.host`, i.e. the `X-Forwarded-For` address only when the proxy is listed in `FORWARDED_ALLOW_IPS`. The counter is in memory **per server process**. Unknown e-mails take as long as wrong passwords (a dummy hash is verified). A password longer than 72 bytes returns `400`.

New or changed passwords (`POST /users`, `PUT /users/{id}`, `POST /auth/change-password`, admin-portal equivalents) must be **at least 8 characters** (`422` otherwise); existing shorter passwords still log in.

### SSO Login (Microsoft Entra ID)

```
GET /api/auth/sso/login     → Returns the Microsoft authorization URL, sets the sso_nonce cookie
GET /api/auth/sso/callback  → Handles the OAuth callback from Microsoft
```

The OAuth `state` is HMAC-signed and carries the workspace slug plus a nonce. `/auth/sso/login` also sets that nonce as a one-time `sso_nonce` cookie (HttpOnly, SameSite=Lax, path `/`, 10 minutes); the callback only proceeds when the signature is valid **and** the nonce equals the cookie, and clears the cookie whatever the outcome. A callback opened in another browser, replayed, or more than 10 minutes late is refused.

Tenant SSO configuration (`GET /api/sso/config/full`, `PUT /api/sso/config`, `PUT /api/auth/sso/config`, `PUT /api/settings/sso`) never returns the client secret in clear — only `****` plus its last four characters. On write, an omitted secret or the masked value keeps the stored secret, any other value replaces it and `""` clears it. The secret is stored AES-256-GCM encrypted.

```
POST /api/auth/sso/test     → Tests the entered tenant SSO values against Microsoft (nothing is saved)
```

Requires `settings.sso`. Body: `tenant_id` (letters, digits, `.` and `-` only, ≤ 100), `client_id` (≤ 100), `redirect_uri` (≤ 500) and an optional `client_secret` (≤ 200); each value is trimmed. A missing, blank or masked (`****abcd`) secret tests the **stored** secret — the rule the write routes apply — any other value is tested as entered. While organization SSO is active the route answers `409` ("SSO is managed by your organization"; a failed organization lookup is `503`). It writes nothing and never returns the secret. The response is `{credentialsOk, summary, checks: [{name, status, message, code}]}` with `status` one of `pass` / `warn` / `fail` / `manual`: local checks of the four values (GUID shape, a Secret ID pasted as the secret, the redirect URI shape), the outbound proxy setup, then — only when no local check failed — Microsoft's OpenID discovery for the directory and a client-credentials token for the application, and a `manual` reminder to confirm the redirect URI is registered under the Web platform. `credentialsOk` means Microsoft accepted the client ID and secret, not that a user sign-in will work. Only a validated `AADSTS` code from Microsoft's answer reaches the response. The organization test in the admin portal (`POST /admin/organizations/{id}/sso/test`, saved values) runs the same diagnostic (`app/services/sso_test.py`).

### Logout

```
POST /api/auth/logout
```

## Tenant API Routes

All tenant routes are prefixed with `/t/{slug}/api/`.

### Access levels

Every route is gated on a **permission key** from the catalogue in `app/services/permissions.py` (61 keys; `GET /api/permissions` lists them). A role holds each key as `allow`, as `approval` (only the three own-booking keys) or not at all. The Administrator role holds every key. A missing key returns `403` with `detail` `Permission required: <key>` (several alternatives: `… <a> or <b>`).

The **Auth** column used below names the key; the label says who holds it with the shipped roles:

| Level | Who passes |
|-------|------------|
| **user** | Any authenticated user |
| **superuser** (`key`) | Holders of the key — Superuser and Administrator by default |
| **admin** (`key`) | Holders of the key — Administrator only by default |
| **admin role** | The Administrator role itself (`require_admin`): role and approval-policy writes only, so nobody can lock the tenant out |
| **user (PM)** (`key`) | Holders of the key, **or the project's manager** (`projects.pm_id == user.id`) when the key is in the PM bundle and the role holds `projects.manage_as_pm` |
| **user (PM/own-assignment)** | Holders of `assignments.manage_others` or the project's manager (*editor first*); otherwise **the staff member the assignment books**, in the mode of `assignments.self_create` / `self_update` / `self_remove`: `allow` → done, `approval` → `202` approval request, no mode → `403` |

The PM bundle is `projects.edit_any`, `projects.archive`, `assignments.manage_others`, `equipment_bookings.manage`, `kanban.move_any` and `custom_columns.set_values`.

The per-project levels are checked inside the handler (`app/services/project_access.py`) after the entity is loaded, against a `project_id` derived server-side from the path or the loaded phase/subphase/assignment row — a `project_id` in the request body is never used for the check. Failures return `403`; a missing project/phase/subphase returns `404`.

**Visible sites.** Every route is also limited to the caller's visible sites: every site with `sites.view_all` (administrators by default), otherwise the sites in their account (`app/services/site_access.py`). A `siteId` parameter or body `site_id` outside them, and any write on a project or site outside them, return `403`; reading a site, team, person, equipment item or absence outside them returns `404`; lists are filtered. Site-less projects and equipment need `sites.view_all`. The `views.*` keys gate the reads behind their views: `views.kanban` (the Kanban comment counts — comment threads and the mention list need only visibility; while the `kanban_enabled` setting is `false` nobody holds it, administrators included, and `/api/auth/me` leaves it out of `permissions` — the card status, assignee and comment writes are unaffected), `views.staff` (per-person availability and assignments), `views.equipment` (equipment, bookings, blocks), `views.crosssite` (`includeOtherSites=true`, which lists every visible site's projects in full) and `views.archived` (`archived=true`; `archived=all` leaves archived projects out without it).

### Validation

- **Date order**: a body whose `end_date` is before its `start_date` is rejected with `422` on projects, phases, subphases, staff assignments, equipment bookings, equipment blocks and absences. Partial updates are checked against the merged row.
- **References**: unknown ids in a body (site, project manager, staff member, skill, absence type, …) return `400` or `404` instead of a database error.
- **Date query parameters** (`startDate` / `endDate` on availability, holidays, events, notes) must be `YYYY-MM-DD` (`400` otherwise). The staff and equipment availability endpoints also require `startDate <= endDate` and cap the range at 366 days.
- **Allocation**: every staff assignment — project, phase and subphase level, create and update, and Kanban assignees — takes an integer `allocation` of **1–100** (`422` otherwise).

### Projects

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/t/{slug}/api/projects` | user | List all projects (with phases, subphases, assignments) |
| `POST` | `/t/{slug}/api/projects` | superuser (`projects.create`) | Create a project at a visible site |
| `GET` | `/t/{slug}/api/projects/details` | user | A page of projects with their full hierarchy: the parameters, visibility rules and pagination of the list (`archived`, `siteId`, `includeOtherSites`, `offset`, `limit` ≤ 200), each item exactly what `GET /projects/{id}` returns; answers `{items, total, offset, limit}`. Load every project with one request per 200 projects instead of one per project |
| `GET` | `/t/{slug}/api/projects/{id}` | user | Get project details with full hierarchy |
| `PUT` | `/t/{slug}/api/projects/{id}` | user (PM) (`projects.edit_any`) | Update a project — every field, including `pm_id` (so a manager can hand the project over; an explicit `null` clears it), `archived` (needs `projects.archive`), `tag_ids`, `team_ids` and `field_values` |
| `DELETE` | `/t/{slug}/api/projects/{id}` | superuser (`projects.delete`) | Delete a project (not in the PM bundle: a project manager cannot) |

Project list and detail responses carry `team_ids`; create and update accept `team_ids` (omitted = unchanged, `[]` = no team). Every team must be at the project's site (`400`; a project without a site cannot have teams). Unknown team ids are dropped silently, like unknown tag ids, so a What-If replay survives a team deleted in the meantime. Changing the teams re-checks the project's tags and dropdown-field items: a tag or item limited to teams the project no longer shares is refused (`400`).

**Project field values.** List and detail responses carry `field_values`, an object keyed by the [project field](#project-fields) id as a string: a text field → string, number → number (rounded half-up to the field's `decimals` when written; stored values are never rewritten when `decimals` changes), toggle → boolean (`false` is a value), select → the item id, multiselect → the item ids in item order, e.g. `{"1": "Pilot plant", "2": 1250, "3": false, "4": 42, "5": [51, 52]}`. Fields without a value are absent; `includeOtherSites` rows carry their values like any other. `POST` and `PUT` accept `field_values: {field_id: value}` (at most 500 keys, `422` beyond); only the fields given change, and `null`, `""` or `[]` clears one. A select takes an item id or a one-item list, a multiselect a list (at most 500 items, duplicates folded). Unknown field and item ids are dropped silently, like unknown tag ids (What-If replay).

| Status | Detail |
|--------|--------|
| `422` | `Invalid value for "<field>"` (wrong type, non-finite number, too many items); `"<field>" can be at most 2000 characters` |
| `400` | `The item "<item>" is not an item of "<field>"`; `Only one item of "<field>" can be chosen`; `The item "<item>" of "<field>" is not available at this project's site`; `The item "<item>" of "<field>" is limited to teams this project is not part of` |

### Phases & Subphases

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `POST` | `/t/{slug}/api/projects/{id}/phases` | user (PM) | Create a phase |
| `PUT` | `/t/{slug}/api/phases/{id}` | user (PM) | Update a phase (dates, name, dependencies, completion); a date change fits the phase's unlinked bookings (see [Booking segments](#booking-segments)); optional `weekday_move` |
| `DELETE` | `/t/{slug}/api/phases/{id}` | user (PM) | Delete a phase with its subphases and their assignments, comments and custom-column values |
| `PUT` | `/t/{slug}/api/projects/{id}/phases/reorder` | user (PM) | Reorder phases |
| `POST` | `/t/{slug}/api/phases/{id}/subphases` | user (PM) | Create a subphase |
| `POST` | `/t/{slug}/api/subphases/{id}/children` | user (PM) | Create a nested subphase |
| `PUT` | `/t/{slug}/api/subphases/{id}` | user (PM) | Update a subphase (dates, name, dependencies); a date change fits its unlinked bookings like a phase; optional `weekday_move` |
| `DELETE` | `/t/{slug}/api/subphases/{id}` | user (PM) | Delete a subphase |
| `PUT` | `/t/{slug}/api/subphases/{parent_id}/reorder` | user (PM) | Reorder the subphases under a parent |

`completion` on phase/subphase updates: an omitted field leaves it unchanged; an explicit `null` resets it to 0 % (and the Kanban status to To Do). Status and completion are always derived together server-side (`apply_completion`).

**Dependencies** are a JSON array on each phase/subphase: `[{"id": 41, "type": "FS", "lag": 0, "entity": "phase"}]`. `type` is `FS`/`SS`/`FF`/`SF` (missing = `FS`), `lag` is in days, and `entity` (`phase` or `subphase`) names the predecessor's kind, because phase and subphase ids are separate sequences. Clients always write `entity`; legacy entries without it are resolved phase-first.

### Staff

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/t/{slug}/api/staff` | List the bookable people (`is_resource` true, whatever the role) at the visible sites |
| `GET` | `/t/{slug}/api/staff/{id}` | Get a staff member |
| `GET` | `/t/{slug}/api/staff/{id}/availability?startDate=&endDate=` | Availability calculation (validated dates, at most 366 days; `views.staff`; approved bookings only) |

Staff endpoints are read-only — staff members *are* users and are created and managed via the `/users` endpoints.

`GET /staff` lists only users with `is_resource` true — an administrator appears once marked bookable, a non-bookable user of any role does not; `GET /staff/{id}` returns any visible person. `GET /staff` returns one row per user–site pair; each row's `team_ids` are the user's teams **at that row's site**. `GET /staff/{id}` returns all of them.

### Equipment

Equipment can belong to several sites (`equipment_sites`), like staff. Every response carries `site_ids` / `site_names` (all linked sites) next to the legacy `site_id` / `site_name`.

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/t/{slug}/api/equipment?siteId=&includeAllSites=` | user (`views.equipment`) | Active equipment at the visible sites as a plain array (no pagination envelope), **one row per equipment–site pair** — like `GET /staff`. Each row's `site_id`/`site_name` is that pair's site; `siteId` limits the rows to one site |
| `GET` | `/t/{slug}/api/equipment/all` | superuser (`equipment.manage`) | All equipment at the visible sites, including inactive — one row per item |
| `GET` | `/t/{slug}/api/equipment/{id}` | user (`views.equipment`) | One item (one row, with `site_ids`; `404` unless linked to a visible site) |
| `POST` | `/t/{slug}/api/equipment` | superuser (`equipment.manage`) | Create an item — `{name, type, description?, site_ids: [..]}` |
| `PUT` | `/t/{slug}/api/equipment/{id}` | superuser (`equipment.manage`) | Update an item; `site_ids`, when given, replaces its site links |
| `DELETE` | `/t/{slug}/api/equipment/{id}` | superuser (`equipment.manage`) | Delete an item |
| `GET` | `/t/{slug}/api/equipment/{id}/availability?startDate=&endDate=` | user (`views.equipment`) | Per-day availability for a date range (validated, at most 366 days) |

Equipment can also be limited to teams: `team_ids` on create and update (omitted = unchanged on update), `team_ids` / `team_names` in every response. The rule is **per site** — a site with none of the equipment's teams keeps it open to the whole site; at a site with listed teams only those teams see it under the team filter. Every team must be at one of the equipment's sites (`400`); a `site_ids` change without `team_ids` drops the teams of the sites removed.

`site_ids` must not be empty (`422`). Clients that predate multi-site equipment may still send `site_id`, which is taken as `[site_id]`. The legacy `equipment.site_id` column is kept as the "primary site" — the lowest linked site id. Equipment (and its blocks) may only be created, edited or deleted when its sites are **all** among the caller's visible sites (`403` otherwise); with `sites.view_all`, any.

Deleting a site removes its links: equipment still linked to another site survives (its `site_id` is re-pointed), and only equipment left with no site is deleted.

### Equipment Blocks (Maintenance / Out-of-service)

Block periods mark equipment as unavailable for booking. See [Equipment Booking — Maintenance Blocks](../user-guide/equipment-booking.md#maintenance-blocks) for the user-facing behaviour.

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/t/{slug}/api/equipment-blocks?siteId=&equipmentId=` | List equipment blocks (optional filters; `siteId` matches any site the equipment is linked to) |
| `GET` | `/t/{slug}/api/equipment/{id}/blocks` | List blocks for one equipment item |
| `POST` | `/t/{slug}/api/equipment-blocks` | Create a block (`equipment_blocks.manage`) |
| `PUT` | `/t/{slug}/api/equipment-blocks/{id}` | Update a block |
| `DELETE` | `/t/{slug}/api/equipment-blocks/{id}` | Delete a block |

### Assignments

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `POST` | `/t/{slug}/api/projects/{id}/staff` | user (PM/own-assignment) | Assign staff at project level (optional `comment`, see below) |
| `PUT` / `DELETE` | `/t/{slug}/api/assignments/{id}` | user (PM/own-assignment) | Update / remove project-level assignment |
| `POST` | `/t/{slug}/api/phases/{id}/staff` | user (PM/own-assignment) | Assign staff at phase level (optional `comment`, `unpinned`) |
| `PUT` / `DELETE` | `/t/{slug}/api/phase-staff/{id}` | user (PM/own-assignment) | Update / remove phase-level assignment |
| `POST` | `/t/{slug}/api/subphases/{id}/staff` | user (PM/own-assignment) | Assign staff at subphase level (optional `comment`, `unpinned`) |
| `PUT` / `DELETE` | `/t/{slug}/api/subphase-staff/{id}` | user (PM/own-assignment) | Update / remove subphase-level assignment |
| `POST` | `/t/{slug}/api/projects/{id}/equipment` | user (PM) (`equipment_bookings.manage`) | Book equipment on a project — `{equipment_id, start_date, end_date, note?}`. Equipment is always booked on the project, also from a phase or subphase row (there is no phase / subphase equipment route) |
| `PUT` / `DELETE` | `/t/{slug}/api/equipment-assignments/{id}` | user (PM) (`equipment_bookings.manage`) | Update / remove equipment booking — PUT `{equipment_id?, start_date?, end_date?, note?}` |

The *own-assignment* rule lets a user add, change and remove the assignments that book **their own** time (`staff_id` equal to their id) — self-assignment — without being able to touch anyone else's, as far as their role's `assignments.self_*` keys allow. For phase- and subphase-level writes the project is derived from the loaded phase/subphase; a `project_id` in the body is ignored.

**Own bookings that need approval.** When the caller books themself and the matching `assignments.self_*` key is in `approval` mode, the nine staff routes above and the two Kanban join/leave routes answer **`202`** `{success: true, pending: true, request_id, id}` instead of writing:

- a create inserts the row with `approval_status: "pending"` (excluded from availability, card moves and assignee notifications) and files the request;
- an update or removal leaves the row as it is and files the request with the `requested` (and `previous`) values;
- deleting one's own pending create cancels it and answers `200` `{success: true, cancelled: true, request_id, id}`; updating it amends the request.

**A comment with the booking.** The three staff `POST`s take an optional `comment` (up to 4 000 characters, mentions written `@[Name](id)`; blank = none). Written directly, it is added to the booking's comment thread — the card's for a phase or subphase booking, the project's for a project-level one — as the caller's comment, and needs `kanban.comment` (`403`, nothing written, otherwise). The mentioned people and the thread's assignees are notified (`mention` / `comment`); the booked person and the project's manager instead see its beginning in their change notification. With a `202` it becomes the request's `note`: the approvers see it, and approving a create adds it to the thread as the requester's comment when they may comment (`kanban.comment`). The responses are unchanged.

**A note on an equipment booking.** `note` (up to 2 000 characters, blank = none) on the equipment `POST` and `PUT`; on `PUT`, leaving it out keeps it and `null` or blank clears it. Equipment booking responses, `GET /equipment/{id}/assignments` and `equipmentAssignments` in `GET /projects/{id}` carry `note`; the project manager's notification of a new booking ends with it. Changing only the note notifies nobody.

Related rules: the `POST`s (and the Kanban assignee `POST`) return `404` for an unknown person and `400` `This person is not bookable as a resource` when the person's `is_resource` is false — checked before any `202`, so no request is filed; their existing rows can still be updated and removed. The `POST`s return `409` when the person is already booked on the target (a pending booking counts; at project level only with the same dates; on a phase or subphase only for explicit overlapping dates — a dateless one is placed, see [Booking segments](#booking-segments)); an editor's `PUT`/`DELETE` on someone else's pending create returns `409` (*approve or reject it instead*); an editor's direct write on a row with an open request closes that request as `expired` (`overtaken`). Assignment rows carry `approval_status`, and in `GET /projects/{id}` an `approval` object (`{request_id, action, requester_id, requested, previous, created_at, can_decide}` or `null`).

#### Booking segments

A phase or subphase booking is either **linked** (no own dates: it covers the card's dates and follows them) or an **unlinked segment** with its own `start_date` / `end_date` inside the card. A person may hold several segments on one card as long as their dates do not overlap (inclusive days; adjacent days are fine).

**Placement of a dateless create.** A `POST` without dates (phase, subphase, and the Kanban assignee `POST`) is booked **linked** when the person has no booking on the card — except the Kanban assignee `POST` and a phase / subphase `POST` with `"unpinned": true` (the resource-panel drop, 2.2.0), whose first booking gets the card's own dates, read under the card lock (`linked: false`, unpinned, as the assignment dialog sends since 2.1.0); otherwise it is placed (`app/services/booking_segments.py` `place_booking`, server-only): the **largest free stretch** of the card (ties → the earliest) becomes the new segment; with no free day and **one** booking spanning the whole card (linked, or unlinked over the whole card) on a card of two days or more, that booking is shortened to the first half (the longer half on odd lengths) and the new segment gets the second half. When the person's bookings already cover the card otherwise → `409` `This person's bookings already cover the whole card — shorten one of them first`; when the one full-span booking to split is pending → `409` `This booking already awaits approval`. The response carries `adjusted: [{id, start_date, end_date, linked: false}]` naming the shortened booking (`[]` when nothing was shortened). The card row, then the person's rows on it, are locked (`FOR UPDATE`) while placing, so placements on one card run one after another (two concurrent ones never land in the same stretch).

- `POST /phases/{id}/staff` and `POST /subphases/{id}/staff` accept optional `start_date` / `end_date` (`YYYY-MM-DD`): both given = an unlinked segment, neither = linked or placed (above). `unpinned` (boolean, default `false`; ignored by the project-level `POST`) asks for an unpinned first booking when no dates are given (above), and with dates is a `422` `An unpinned booking takes the card's dates: give no dates`. One date without the other → `422` `Give both dates or neither` (an inverted range → the usual `422`); dates outside the card → `400` `Booking dates must lie within the phase` (or `the subphase`); dates overlapping another booking of that person on the card → `409` `This person is already booked on this card for overlapping dates` (a linked booking spans the whole card, so it overlaps everything; a pending one answers `This booking already awaits approval`).
- `PUT /phase-staff/{id}` and `PUT /subphase-staff/{id}` take `allocation`, `start_date` and `end_date`, each optional. Both dates set = (re)date the segment, explicit `null` on both = relink it to the card. The same `422` / `400` / `409` rules apply; the overlap is checked only when the dates change, and never against the row itself. A direct write answers `{"success": true, "linked": <bool>}`.
- Responses (the `POST`s, and every phase/subphase `staffAssignments` item of `GET /projects/{id}`) carry the **effective** `start_date` / `end_date` (the row's own, else the card's) and `linked`; project-level rows carry `linked: false`.
- Own bookings in approval mode carry the dates in the request: `requested` / `previous` hold `{allocation, start_date, end_date}` for a segment, and explicit `null` dates for a relink. A dateless create files the planned dates plus `"placement": "auto"` in `requested` (an unpinned first booking files the card's dates without the marker, so approving re-checks its overlap like a dated create), and leaves the full-span booking it would split untouched until the decision (meanwhile the two overlap: moving that booking across the planned half, or a further dateless create, answers `409`). Approving re-checks the dates inside the card and, for a create or a date change, the overlap (`409`, request closed `expired` / `duplicate`); an auto-placed create is **re-planned** instead against the approved bookings at that moment — it applies the split or the free stretch, possibly other dates than those filed (or linked when the other bookings are gone), rewrites `requested` to the dates that landed, and closes `expired` / `duplicate` with `409` when there is no room left.
- **Fit rule** (`PUT /phases/{id}`, `PUT /subphases/{id}`, in the same transaction): when the card keeps its duration and only moves, every unlinked segment moves by the same number of days; on any other date change each segment is clamped to the new dates, and a segment left entirely outside is placed against the nearest edge with its length kept (capped to the card). The dates stored in open approval requests on those rows are fitted the same way. The rule is shared with the frontend (`app/services/booking_segments.py` ↔ `frontend/src/utils/bookingSegments.ts`). A shrink can leave two segments of one person overlapping; they are stored as they are until one of them is edited.
- **`weekday_move`** (optional boolean on both PUTs, default `false`; anything else — `"yes"`, `1` included — is a `422`): the card was moved by whole weekdays — what the Gantt does when it is dragged with the weekends hidden and *Weekends are working days* off (and when it undoes or redoes such a drag), where Monday-to-Friday moved one column becomes Tuesday-to-Monday. Each unlinked segment (and the dates in its open requests) is then moved by as many Monday-to-Friday days as the card's start, keeps the weekdays it covers and is clamped into the card. The flag is explicit because the dates alone cannot tell a weekday move from a calendar one. It changes nothing but the fit: the card's dates are stored as sent.
- Kanban: `DELETE /kanban/cards/{entity_type}/{id}/assignees/{staff_id}` answers `409` `This person has several bookings on this card — remove them one by one` when the person holds two or more bookings there; remove them through `DELETE /phase-staff/{id}` / `DELETE /subphase-staff/{id}`.

`PUT` / `DELETE /equipment-assignments/{id}` are implemented once, in `app/routers/equipment.py`; the duplicate (shadowed) handlers that used to live in `assignments.py` were removed.

### Vacations (Absences)

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/t/{slug}/api/vacations?siteId=` | List vacations — with `siteId` (needs `absences.view_others` and a visible site, `403` otherwise), those of that site's staff; without it, the caller's own plus, with `absences.view_others`, those of the people at their visible sites (every site with `sites.view_all`). `GET /vacations/{id}` is `404` outside that scope |
| `POST` | `/t/{slug}/api/vacations` | Create a vacation |
| `POST` | `/t/{slug}/api/vacations/import` | Bulk-import absences for one person (e.g. parsed from an `.ics` file) |
| `PUT` | `/t/{slug}/api/vacations/{id}` | Update a vacation |
| `DELETE` | `/t/{slug}/api/vacations/{id}` | Delete a vacation |

Create, update and the response carry an optional `absence_type_id` (see [Absence Types](#absence-types)). A `null` type is treated as *unavailable*, matching the behaviour before absence types existed. An unknown id is rejected with `400`. Recurring absences are still encoded in `description` as `[R:1,3]` (days of week, 0 = Sunday).

Creating or importing one's own absences needs `absences.manage_own`; anyone else's `absences.manage_others` (superusers and administrators by default), for people sharing a visible site. The import skips items whose `(start_date, end_date)` already exists for that person (or repeats within the batch), writes everything in one transaction, and accepts at most 1000 items:

```
POST /t/{slug}/api/vacations/import
Content-Type: application/json

{
    "staff_id": 12,
    "items": [
        {"start_date": "2026-12-21", "end_date": "2026-12-31", "description": "Christmas", "absence_type_id": 1},
        {"start_date": "2027-01-15", "end_date": "2027-01-15", "description": "Working from home", "absence_type_id": 2}
    ]
}

→ {"created": 2, "skipped": 0}
```

### Absence Types

Tenant-wide categories of time off. Reading is open to any authenticated user; every write needs `absence_types.manage` (administrators by default).

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/t/{slug}/api/absence-types` | List all types (active and inactive), ordered by `sort_order` |
| `POST` | `/t/{slug}/api/absence-types` | Create a type — `{name, color, counts_as_unavailable?, is_active?}`; appended at the end |
| `PUT` | `/t/{slug}/api/absence-types/reorder` | Reorder — `{type_order: [ids...]}` |
| `PUT` | `/t/{slug}/api/absence-types/{id}` | Partial update of `name`, `color`, `counts_as_unavailable`, `is_active` |
| `DELETE` | `/t/{slug}/api/absence-types/{id}` | Delete — `409` while any vacation still uses the type (deactivate it instead) |

`color` must be `#RRGGBB`; names are unique (`400` on a duplicate). Response fields: `id`, `name`, `color`, `counts_as_unavailable`, `sort_order`, `is_active`, `created_at`, `updated_at`. Inactive types are still returned so existing absences keep their label and color; clients hide them from pickers.

### Bank Holidays

Holiday writes need `bank_holidays.manage` (superusers and administrators by default) and a visible site (`403` otherwise); reads of a site outside the visible ones are `403` too.

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/t/{slug}/api/sites/{id}/holidays?year=` | Holidays of a site |
| `GET` | `/t/{slug}/api/holidays?siteId=&startDate=&endDate=` | Holidays of a site within a date range |
| `POST` | `/t/{slug}/api/sites/{id}/holidays` | Add a custom holiday — `{date, end_date?, name}` |
| `PUT` | `/t/{slug}/api/sites/{id}/holidays/{holiday_id}` | Edit any holiday (partial `date`, `end_date`, `name`). The holiday becomes custom (`is_custom = 1`) |
| `DELETE` | `/t/{slug}/api/sites/{id}/holidays/{holiday_id}` | Delete any holiday, custom or fetched; a fetched one returns on the next refresh (while the Nager import is on) |
| `POST` | `/t/{slug}/api/sites/{id}/holidays/import` | Bulk-import custom holidays — `{items: [{date, end_date?, name}]}` → `{created, skipped}` |
| `POST` | `/t/{slug}/api/sites/{id}/holidays/refresh` | Re-fetch public holidays from the Nager API. `409` `Holiday refresh from Nager is turned off` while the `nager_enabled` setting is `false` (after the permission check, before the site lookup) |

Imported items whose `(date, name)` already exists on the site, or repeat within the batch, are skipped. Creating a site with a `country_code`, or changing a site's `country_code`, fetches its holidays the same way — only while `nager_enabled` is on; with it off the stored holidays stay. A refresh replaces the site's non-custom holidays and skips any Nager holiday falling on a day already covered by a custom holiday, so edited and imported holidays are never overwritten or duplicated.

### Company Events

An event can be linked to several sites. Responses include `site_ids` (all linked sites, sorted) and, for compatibility, `site_id` (the first of them), plus `counts_as_unavailable` — `true` marks the event as a **site closure**: staff on its sites are unavailable for its dates (default `false`: displayed only). Writes need `company_events.manage` and every site involved must be visible.

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/t/{slug}/api/sites/{id}/events?year=` | Events linked to a site |
| `GET` | `/t/{slug}/api/events?siteId=&startDate=&endDate=` | Events linked to a site within a date range |
| `POST` | `/t/{slug}/api/events` | Create an event on one or more sites — `{date, end_date?, name, color?, site_ids, counts_as_unavailable?, team_ids?}` |
| `PUT` | `/t/{slug}/api/events/{id}` | Partial update (incl. `counts_as_unavailable`); `site_ids`, when given, replaces the event's site links; `team_ids`, when given, replaces its teams |
| `DELETE` | `/t/{slug}/api/events/{id}` | Delete the event from every site |
| `POST` | `/t/{slug}/api/events/import` | Bulk import — `{site_ids, color?, counts_as_unavailable?, items: [{date, end_date?, name}]}` → `{created, linked, skipped}` |
| `POST` | `/t/{slug}/api/sites/{id}/events` | Legacy: create an event on a single site (also accepts `counts_as_unavailable`) |
| `DELETE` | `/t/{slug}/api/sites/{id}/events/{event_id}` | Legacy: unlink the event from that site; it is deleted only when no site is left |

On import, an existing event with the same `(date, end_date, name)` is reused: it gains any missing target-site links (counted in `linked`) instead of being duplicated. Events already linked to every target site, and repeats within the batch, count as `skipped`. The request-level `counts_as_unavailable` applies to newly created events only; reused events keep their own setting.

Responses also carry `team_ids`. An event can be limited to teams of its sites, per site: a site with none of the event's teams gets the whole event. Each team must be at one of the event's sites (`400`); a `site_ids` change without `team_ids` drops the teams of the sites removed. The import and the legacy single-site create always make whole-site events.

Closures are evaluated client-side (`frontend/src/utils/siteClosure.ts`): there is no availability endpoint change, and bank holidays still do not reduce availability. A closure limited to teams makes only those teams' members unavailable at that site; it never shades the calendar header. A plain event limited to teams is still shown to the whole site.

### Equipment Types

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/t/{slug}/api/equipment-types` | List all equipment types |
| `PUT` | `/t/{slug}/api/equipment-types/{old_type}?new_type=` | Rename an equipment type on every item that uses it (`equipment_types.manage`) |
| `DELETE` | `/t/{slug}/api/equipment-types/{type_name}` | Delete an equipment type (`equipment_types.manage`) — `409` while any equipment uses it |

There is no create endpoint: a type exists as long as some equipment carries it. A type may be renamed or deleted only when every piece of equipment of that type is at one of the caller's visible sites (`403` otherwise).

### Tags

Project tags are colored labels shared across all projects in the instance. See [Gantt Charts — Tags](../user-guide/gantt-charts.md#tags) for the user-facing behaviour. To attach or detach tags from a project, send a `tag_ids` array in the project `PUT` payload; a project embeds its tags as `{id, name, color}`.

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/t/{slug}/api/tags` | List all tags in `sort_order, name` (`all_sites`, `site_ids`, `team_ids`, `sort_order`) |
| `POST` | `/t/{slug}/api/tags` | Create a tag (`tags.manage`) |
| `PUT` | `/t/{slug}/api/tags/{id}` | Update a tag — name, color, sites, teams (`tags.manage`) |
| `PUT` | `/t/{slug}/api/tags/reorder` | `{tag_order: [ids]}` (`tags.manage`) |
| `DELETE` | `/t/{slug}/api/tags/{id}` | Delete a tag from every project (`tags.manage`) |

A tag can be limited to teams with `team_ids`. Per site: no team of the tag at a site means every project there may carry it; otherwise only projects sharing one of those teams (`400` on the project write). Each team must be at one of the tag's sites unless the tag applies to all sites (`400`). Narrowing `team_ids` while projects at those teams' sites outside them use the tag is refused with `409`; narrowing the sites without `team_ids` drops the teams of the sites removed. Tag bodies reject unknown keys (`422`) — `group_id` included.

!!! warning "Removed in 2.0.0"
    Tag groups are gone: `/api/tag-groups` answers `404`/`405`, and tags no longer carry `group_id`. The upgrade converts every group into a dropdown [project field](#project-fields) (a single-select group → `select`, any other → `multiselect`), its tags into the field's items and the projects' tags of the group into selections.

### Project Fields

Fields every project carries besides the built-in ones (see [Settings — Project fields](../user-guide/settings.md#project-fields)). Every authenticated user reads them; writes need `project_fields.manage` (administrators by default). Writes are configuration: they bypass What-If queuing and broadcast a coarse `change:project_field`. Values are written on the project (`field_values`, see [Projects](#projects)).

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/t/{slug}/api/project-fields` | Every field in `sort_order, id` with its items |
| `GET` | `/t/{slug}/api/project-fields/{id}/usage` | `{projects: n}` — projects holding a value or an item of the field |
| `POST` | `/t/{slug}/api/project-fields` | `{name, field_type, decimals?}` → `201`, appended last; `decimals` (0–3, number fields only, `422` otherwise) |
| `PUT` | `/t/{slug}/api/project-fields/reorder` | `{field_order: [ids]}` (≤ 500; unknown ids ignored) |
| `PUT` | `/t/{slug}/api/project-fields/{id}` | `{name?, field_type?, decimals?}` — the type cannot change (`422`); `decimals` applies whenever sent, `null` = as typed (a non-null value on another type `422`) |
| `DELETE` | `/t/{slug}/api/project-fields/{id}` | `204`; its items, values and selections go with it |
| `POST` | `/t/{slug}/api/project-fields/{id}/options` | Add an item `{name, color?, all_sites?, site_ids?, team_ids?}` → `201` (dropdown fields only) |
| `PUT` | `/t/{slug}/api/project-fields/{id}/options/reorder` | `{option_order: [ids]}` within the field |
| `PUT` | `/t/{slug}/api/project-fields/options/{oid}` | Update an item |
| `DELETE` | `/t/{slug}/api/project-fields/options/{oid}` | `204`; removed from every project |

A field is `{id, name, field_type, sort_order, options}` with `field_type` one of `text`, `number`, `toggle`, `select`, `multiselect` (`options` is `[]` for the first three); an item is `{id, name, color, sort_order, all_sites, site_ids, team_ids}`. Items follow the tag rules: `color` `#rrggbb` (default `#6366f1`), omitted `all_sites` with `site_ids` = restricted, explicit `all_sites: true` clears the sites, `site_ids` / `team_ids` at most 200, each team at one of the item's sites (`400`), a site-only change drops the teams of removed sites.

| Status | Detail |
|--------|--------|
| `400` | `Field name cannot be empty`; `A project field with this name already exists` (case-insensitive); `Only dropdown fields (select, multiselect) have items`; `Item name cannot be empty`; `This field already has an item with this name`; `Select at least one site or make the item available at all sites`; `The team "<name>" is not at one of the selected sites` |
| `404` | `Project field not found`; `Item not found`; `Site not found`; `Team not found` |
| `409` | Narrowing an item's sites or teams while projects outside still hold it (`N projects at other sites use this item` / `N projects outside these teams use this item`) |
| `422` | `The type of a project field cannot be changed`; a bad colour or type |

Deleting a team is refused (`409`) while a project of the team would keep a tag or item limited to other teams of the site.

### Teams

A team is a named group of people at **one** site. Every authenticated user can read the teams of their visible sites; `teams.manage` holders manage them at their visible sites (`403` otherwise). Team writes are configuration: they bypass What-If queuing and broadcast a `change:team` event. See [Settings — Teams](../user-guide/settings.md#teams) for the user-facing behaviour.

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/t/{slug}/api/teams?siteId=` | user | Every team, inactive ones included, ordered by site then name; `siteId` limits the list to one site |
| `GET` | `/t/{slug}/api/teams/{id}` | user | One team (`404` if missing) |
| `POST` | `/t/{slug}/api/teams` | superuser (`teams.manage`) | Create a team — `{site_id, name, description?, color?, active?, member_ids?}` |
| `PUT` | `/t/{slug}/api/teams/{id}` | superuser (`teams.manage`) | Partial update — `{name?, description?, color?, active?, member_ids?}`; the site cannot change |
| `DELETE` | `/t/{slug}/api/teams/{id}` | superuser (`teams.manage`) | Delete the team; its memberships and its project, tag, equipment and event links go with it. `409` when it would strand projects (see below) |

Response: `{id, site_id, name, description, color, active, member_ids, created_at, updated_at}`.

- **Name**: 1–100 characters (`422` otherwise), trimmed, unique per site — a name of only spaces or a duplicate at the site is `400`. An unknown `site_id` is `404`.
- **Members**: `member_ids` replaces the member list; every member must belong to the team's site (`400` otherwise).
- **Clearing**: an explicit `null` clears `description` or `color`; other omitted or `null` fields are left unchanged. `color` is `#RRGGBB`.
- **Inactive teams** keep scoping everything they are linked to; only the header team filter leaves them out.
- **Deleting a team** is `409` while a project of the team holds a tag also limited to other teams at the site, none of which the project is in (the tag would no longer apply to it); `detail` counts those projects.
- **Deleting a site** deletes its teams with all their links.

`team_ids` on other resources:

| Resource | Field | Rule |
|----------|-------|------|
| Projects | `team_ids` (read, create, update) | Teams at the project's site |
| Staff | `team_ids` (read) | Per `/staff` row: the teams at that row's site |
| Users | `team_ids`, `team_names` (read); `team_ids` on `POST` / `PUT /users` | Each team at one of the user's sites; only teams at the caller's visible sites; removing a site from a user drops that site's teams |
| Equipment | `team_ids`, `team_names` (read); `team_ids` on create / update | Per site; no team at a site = the whole site |
| Tags | `team_ids` (read, create, update) | Per site, as above; `409` when narrowing would strand projects |
| Company events | `team_ids` on `POST /events` and `PUT /events/{id}` | Per site, as above |

### Import & Export

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/t/{slug}/api/import/project` | Import a project from CSV / XML / MPP (multipart upload) at a visible site (`projects.import`, like every import route) |
| `POST` | `/t/{slug}/api/import/mpp` | Parse a Microsoft Project file (`.mpp`/`.mpt`/`.mpx`) for preview — requires Java |
| `GET` | `/t/{slug}/api/import/mpp/test` | Diagnostic — verify Java/MPP toolchain is available |
| `GET` / `POST` | `/t/{slug}/api/export/csv/{id}` | Export a single project as CSV (`projects.export`) |
| `POST` | `/t/{slug}/api/export/mpp/{id}` | Export a single project for Microsoft Project (`projects.export`) |
| `GET` | `/t/{slug}/api/export/site/{site_id}/excel` | Export the full site (multi-sheet `.xlsx`; the Users sheet has a **Bookable** column for `is_resource`) — `sites.export`, visible sites only |

Import uploads are limited to **20 MB** (`413` above that) and are parsed in a worker thread. Exports prefix text cells that start with `=`, `+`, `-`, `@`, tab or CR with `'` (spreadsheet formula injection guard).

### Custom Columns

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/t/{slug}/api/custom-columns` | List custom column definitions |
| `POST` | `/t/{slug}/api/custom-columns` | Create a custom column |
| `PATCH` | `/t/{slug}/api/custom-columns/{id}` | Update a custom column |
| `DELETE` | `/t/{slug}/api/custom-columns/{id}` | Delete a custom column |
| `PATCH` | `/t/{slug}/api/custom-columns/reorder` | Reorder columns |
| `PUT` | `/t/{slug}/api/custom-columns/values` | Write a column value (`/values/batch` for bulk) |
| `DELETE` | `/t/{slug}/api/custom-columns/values/{column_id}/{entity_type}/{entity_id}` | Clear a value |

Column definitions (create, update, delete, reorder) need `custom_columns.manage` (administrators by default); values need `custom_columns.set_values` (every built-in role) or the PM bundle on the entity's project, on projects at visible sites. `PUT /values/batch` takes `{updates: [...]}` with at most 500 items, validates each like a single write and applies them in one transaction.

### Kanban

The board has no read endpoint of its own — `GET /projects/{id}` already returns the full phase/subphase tree, and the client derives cards from it. A card is a *leaf* phase or subphase.

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/t/{slug}/api/kanban/projects/{id}/comment-counts` | Comment counts per card for one project |
| `PUT` | `/t/{slug}/api/kanban/cards/{entity_type}/{id}/status` | Move a card between columns (`entity_type` is `phase` or `subphase`) — `kanban.move_any` (PM bundle) or an approved assignee with `kanban.move_assigned` |
| `POST` | `/t/{slug}/api/kanban/cards/{entity_type}/{id}/assignees` | Assign staff — also books their time — user (PM/own-assignment); `400` for a person who is not bookable as a resource. A first booking on the card has the card's own dates (`linked: false`); someone already on the card is [placed](#booking-segments) like a dateless phase/subphase `POST` (`409` when their bookings cover the card); the `201` body is `{success, id, staff_id, staff_name, allocation, start_date, end_date, linked, adjusted}` |
| `DELETE` | `/t/{slug}/api/kanban/cards/{entity_type}/{id}/assignees/{staff_id}` | Unassign and release the booking — user (PM/own-assignment); `409` when the person has several bookings on the card |
| `GET` | `/t/{slug}/api/kanban/sites/{site_id}/comment-counts` | Comment counts for every card of a site (the board's *All projects* mode) |
| `GET` | `/t/{slug}/api/kanban/sites/{site_id}/mentionable-users` | The `@`-mention picker: active members of the site plus every active user whose role sees all sites → `{id, name, job_title}` |
| `GET` / `POST` | `/t/{slug}/api/kanban/cards/{entity_type}/{id}/comments` | Read / post a thread: `entity_type` is `phase` or `subphase` (the card's thread, shared by the Kanban card dialog and the booking dialog) or `project` with the project's id (the thread of its project-level bookings); another type is `422`, an unknown target `404` (an archived project needs `views.archived`, else `403`) |
| `PUT` / `DELETE` | `/t/{slug}/api/kanban/comments/{id}` | Edit / delete a comment |

Permissions: moving a card needs `kanban.move_any` (the project's manager through the PM bundle) or an **approved** assignment on the card plus `kanban.move_assigned`; the comment counts need `views.kanban`; reading a thread and the mentionable users need only the project / site to be visible (`403` outside the visible sites), so the booking dialog's thread works without the board; commenting needs `kanban.comment`, deleting someone else's comment `kanban.moderate_comments`. A comment notifies the people it mentions (`mention`) and the target's approved assignees (`comment`) — for a project thread, the people with an approved project-level booking; its notifications carry `entity_type: "project"` and `entity_id` = the project id. Assigning or unassigning other people follows *user (PM/own-assignment)*: editors manage anyone, and a user may join or leave a card themselves (`staff_id` = their own id) — with a `202` approval request when their role needs approval. The assignee body takes an optional `allocation` (1–100; default: the person's `max_capacity`).

Comments keep a nullable `author_id`: when the author's account is deleted the comment remains with `author_id: null` (shown as *Deleted user*).

The status endpoint returns the resulting `{status, completion}` pair, because the two fields are kept in sync server-side — clients apply the change optimistically and reconcile against this echo.

### Notifications

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/t/{slug}/api/notifications?unread_only=&limit=` | The signed-in user's notifications, newest first |
| `GET` | `/t/{slug}/api/notifications/unread-count` | Unread count for the bell badge |
| `PUT` | `/t/{slug}/api/notifications/{id}/read` | Mark one as read |
| `PUT` | `/t/{slug}/api/notifications/read-all` | Mark all as read |
| `DELETE` | `/t/{slug}/api/notifications/{id}` | Delete one (`204`, no body; `404` when it is not yours or does not exist) |
| `DELETE` | `/t/{slug}/api/notifications` | Delete all of yours, read or unread → `{"deleted": n}` |

**Retention.** A notification read more than 30 days ago is deleted when its owner's list is fetched (`GET /notifications`); unread notifications are kept until read or deleted.

Notification `type` is one of `assigned`, `comment`, `mention`, `status_change`, `approval_requested`, `approval_decided`, `assignment_changed` and `project_changed`. The last two report a change someone else made to the recipient's plan:

- `assignment_changed` goes to the **booked person** when their approved booking is added directly, changed (allocation or dates), removed, when the phase or subphase they are booked on moves or is deleted, or when the project is deleted;
- `project_changed` goes to the **project manager** for the same booking events on their project, equipment bookings added, changed or removed, project field changes (name, dates, customer, confirmed, volume, archived, a hand-over — to the new and the old manager), phases and subphases added, moved or deleted, the project deleted, and an approval applied by someone else.

Never to the person who made the change, never to an inactive user, and never broadcast. `entity_type` is `project`, `phase` or `subphase`; the notification of a project delete has `project_id: null` and `entity_type: null`. Several changes by the same actor on the same project within ten minutes update the recipient's newest **unread** row of that type in place (title `N changes by <Actor> on <Project>`, body the latest change, `created_at` bumped, the entity widened to the project when the changes concern different items) and push it again with the same `id` — clients replace the stored row rather than adding one. These rows are written after the change commits; a notification failure never fails the change.

Every endpoint is implicitly scoped to the session user; there is no user id to pass. Requesting another user's notification returns `404`, not `403`, so the endpoint cannot be used to probe for their existence.

Due-soon and overdue reminders are **not** served here — they are derived in the browser from loaded project data.

### Dashboards

Dashboards (2.3.0) are instance-wide pages of widgets; every query is cut to the caller's visible sites, so a shared dashboard shows each viewer their own numbers. The reads need `views.dashboards`; building needs `dashboards.manage`.

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/t/{slug}/api/dashboards` | The dashboards the caller may open (own, `everyone`, `shared` with a match — see below; administrators: all), default first, then by name: `{id, name, description, visibility, role_ids, site_ids, team_ids, user_ids, shared_with, owner_id, owner_name, is_default, widget_count, can_edit, updated_at}` |
| `GET` | `/t/{slug}/api/dashboards/shareable-users` | The people picker (`dashboards.manage`, else `403`): `[{id, name, job_title, site_names}]` — active members of the caller's visible sites plus every active user whose role sees every site (callers with `sites.view_all`: every active user), each once, the caller included, ordered by first then last name; `site_names` lists the person's sites among the caller's visible ones |
| `GET` | `/t/{slug}/api/dashboards/{id}` | One dashboard with its `widgets` (`{id, kind, title, query, options, layout, sort_order}`, the last three as JSON objects); `404` unless the caller may open it |
| `POST` | `/t/{slug}/api/dashboards` | Create (`dashboards.manage`): `{name, description?, visibility: private \| shared \| everyone, role_ids?, site_ids?, team_ids?, user_ids?, widgets?, source_id?}` → `201`. `source_id` copies the **widgets** of a dashboard the caller may open (`widgets` in the body win) — never its sharing, the body's visibility and lists apply; target validation below; an invalid widget is `422` naming the widget by its title. The caller owns it; `is_default` is never set |
| `PUT` | `/t/{slug}/api/dashboards/{id}` | The owner holding `dashboards.manage`, or an administrator (`404` if the caller may not open it, `403` if they may only view it): the same body as `POST` (no `source_id`); replaces name, description, visibility, the four target lists and — when `widgets` is given — every widget (new ids). Without `widgets` the widgets are kept (the Share dialog). Targets **already on the dashboard** are kept without being re-checked, so a person deactivated since, or a site the owner left, never blocks a save; only newly added ids must be pickable |
| `DELETE` | `/t/{slug}/api/dashboards/{id}` | Same rule; the default dashboard only by an administrator (`403`) → `204`; widgets and target links go with it |
| `POST` | `/t/{slug}/api/dashboards/query` | Answer one metric query (the builder's live preview) |
| `POST` | `/t/{slug}/api/dashboards/{id}/data` | Every widget's result, `{"widgets": {"<widget id>": result \| {error}}, "loaded_at": "<ISO UTC timestamp>"}`; the facts are loaded once for all widgets. A widget that cannot be answered (a deleted project field, a permission the viewer lacks, an invalid query) carries its own `error` |

**Sharing.** `visibility` is `private`, `shared` or `everyone`. A `shared` dashboard is opened by anyone matching **one** of its targets: holding one of the roles (`role_ids`), being a member of one of the sites (`site_ids` — live `user_sites` membership; seeing every site does not match a site), a member of one of the teams (`team_ids`), or named (`user_ids`). Shared access is view only. Each list is at most 200 ids (`422`), de-duplicated and returned ascending; non-`shared` dashboards store four empty lists. Validation, in the order roles → sites → teams → people, the first failure answering:

- `400` `Choose at least one role, site, team or person` — `shared` with all four lists empty
- `404` `Role not found` — an id that is not a role
- `404` `Site not found` — unknown, or outside the caller's visible sites
- `404` `Team not found` — unknown, or at a site outside the caller's visible sites (inactive teams are allowed)
- `404` `Person not found` — unknown, inactive, or not in the caller's `shareable-users` list

`shared_with` resolves the targets to names for anyone who can open the dashboard: `{roles: [{id, name}], sites: [{id, name}], teams: [{id, name, site_name}], users: [{id, name}]}`, each sorted by name. A deleted role, site, team or user drops its link by cascade; a `shared` dashboard left with no target is seen by its owner and administrators only. Deleting the owner deletes their private dashboards; a shared one stays with its links (`owner_id` becomes `null`, administrators edit it).

A **widget** is `{kind, title, query, options, layout, sort_order?}` (at most 50 per dashboard; a save replaces them all, with new ids):

- `kind`: `kpi`, `gauge`, `bar`, `line`, `pie`, `heatmap`, `treemap`, `sankey` or `table` (CHECK `dashboard_widgets_kind_check`; another value is `422`). The server checks the query, not how a kind draws it: the builder keeps a gauge without dimensions, a heatmap and a sankey at exactly two, a treemap at one or two, no `period` dimension and none of the `no_percent` measures on a treemap or sankey, and a pie at one — a widget sent through the API outside these rules is stored and drawn with a fallback
- `title`: 1–120 characters, trimmed
- `options` (all optional, unknown keys `422`): `stacked`, `percent`, `show_legend` (booleans), `orientation` (`horizontal` / `vertical`), `number_format` (`integer` / `decimal` / `percent`), `kpi_bucket` (the key of the value a KPI share shows) `target` — the gauge's or KPI's target in the measure's unit, a number from 0 to 1 000 000 000 (`NaN`, infinities, negatives and text that is not a number are `422`; a numeric string such as `"85"` is read as that number, like any number field); accepted on any kind, used by the gauge and the KPI — and `percent_of_target` (2.6.0, boolean): the gauge or KPI shows value / target × 100 ("91 % of target"), computed by the client and ignored without a target above 0 — and `target_is_goal` (2.6.0, boolean): a gauge's target is a goal to reach, its bands red below 85 % of the target, amber up to it and green from it, for every unit (kept by the client on a gauge with a target above 0 only)
- `layout`: `{lg, md, sm}`, each `{x, y, w, h}` within the 12 / 8 / 4 columns of its breakpoint

Databases created from a pre-release 2.3.0 build allow only the kinds that existed before (`kpi`, `bar`, `line`, `pie` and `table`) until `migrations/add_dashboard_widget_kinds.sql` widens the CHECK; the application applies it itself on every tenant pool creation (see [Database Management](../admin-guide/database.md#widget-kinds)).

A **metric query** is `{measure, dimensions, filters, percent_of, top_n, formula}`:

- `measure`, by family (the order of `shared/metric-matrix.json`):
    - **booking**: `booked_days`, `booked_weeks`, `booking_count`, `people_booked`
    - **project**: `project_count`, `project_weeks`, `project_volume`
    - **phase**: `phase_count`, `phase_weeks` (top-level phases only), `phases_due` (filed on its end date, a milestone on its date; also every milestone subphase at any depth, on its date, `phase_type` = its top phase's type), `phases_overdue` (the same items, due before today and `status != "done"`)
    - **capacity** (needs `views.staff`): `capacity_days`, `capacity_weeks` (2.6.0: capacity days / working days per week, 5 or 7), `available_days` (capacity − booked), `utilisation` (booked / capacity × 100), `people_over_capacity` (distinct people whose booked days exceed their capacity)
    - **equipment** (needs `views.equipment`): `equipment_booked_days`, `equipment_booking_count`, `equipment_booked` (distinct instruments), `equipment_utilisation` (equipment booked days / availability × 100)
- `dimensions` (0–2): `{kind}` with `site`, `team` (the booked person's teams at the project's site; for a capacity measure the person's teams), `project_team`, `person` (needs `views.staff`; on a capacity measure also `absences.view_others` — `dimension_needs` per measure in the JSON), `project`, `project_manager`, `customer`, `confirmed`, `tag`, `phase_type`, `status` (phase measures: `todo`, `in_progress`, `blocked`, `done`, in that order), `equipment` and `equipment_type` (equipment measures, need `views.equipment`; no type → *No type*), `{kind: "field", field_id}` (select, multiselect or toggle field) or `{kind: "period", grain: year | quarter | month | week}`. Which dimensions a measure accepts is the matrix in `shared/metric-matrix.json`; for a capacity measure `site` / `team` are the **person's**, for `equipment_utilisation` `site` is the **equipment's** sites
- `filters`: `site_ids`, `team_ids` (person's teams), `project_team_ids`, `person_ids` (needs `views.staff`; on a capacity measure also `absences.view_others` — `filter_needs`), `project_ids`, `project_manager_ids`, `tag_ids`, `confirmed`, `field_options: {field_id: [item ids]}`, `equipment_ids` and `equipment_types` (exact names, case-sensitive; both need `views.equipment`), `milestones: include | only | exclude` (default `include`), `has_customer` (2.6.0: `true` = projects whose customer is not blank, `false` = blank — `null`, empty or spaces, like the `customer` dimension; no permission), `archived: exclude | include | only` (the last two need `views.archived`), `period: {relative: this_year | last_year | next_year | this_quarter | last_quarter | next_quarter | this_month | last_month | next_month | last_12_months | next_12_months | all}` (calendar years, quarters and months; `last_12_months` ends with the current month and `next_12_months` starts with it, so both include it) or `{from, to}` (at most five years). Each measure takes only its family's filters (`filters` per measure in the JSON): booking = all but the equipment keys and `milestones`; project = booking without `team_ids` / `person_ids`; phase = project + `milestones`; capacity = `site_ids`, `team_ids`, `person_ids`, `archived`, `period`, and `utilisation` also the project filters but `site_ids` (`project_ids`, `project_team_ids`, `project_manager_ids`, `tag_ids`, `field_options`, `confirmed`, `has_customer`), applied to its **booked side only** — the capacity stays that of the people in scope; equipment = project + `equipment_ids`, `equipment_types`, except `equipment_utilisation` = `site_ids`, `equipment_ids`, `equipment_types`, `archived`, `period`. Another filter given with a non-default value is `422` *The <Filter> filter does not apply to <measure>*
- `percent_of`: `null`, `total` or `first_dimension` (needs two dimensions); refused (`422`) for the measures listed in the JSON's `no_percent` (`utilisation`, `equipment_utilisation` — already percentages —, `available_days`, which can be negative, and `people_over_capacity`, counted per bucket against the whole period's people, so its buckets are not parts of the total: *People over capacity cannot be a percentage*). `top_n`: 1–50, not with a `period` first dimension; a composite measure ranks by its own value
- `formula` (2.6.0, a **calculated widget**): `{expression, terms, result?: percent | number}`.
    - `terms`: 1–6 `{name, measure, filters?, total?}`. `name` is a lowercase word (`[a-z][a-z0-9_]*`, at most 40 characters; read in any case), `measure` a summed or counted one (`term_measures` in the JSON: every measure but the four composites), `filters` the term's own (every key but `period`, validated against its measure like a plain query's), `total: true` = not split by the dimensions other than the period (its whole-scope value, per period bucket, in every row).
    - `expression`: at most 200 characters of term names, numbers with a decimal point and an optional `%` (`70%` = 0.7), `+ - * /` (`×` and `÷` accepted), unary minus and brackets (nesting ≤ 20). The grammar and the messages are mirrored by `frontend/src/utils/formula.ts` (shared `FORMULA_CASES`).
    - The query's `measure` must be the first term's and its `filters` carry only the period (the widget's period applies to every term). No `percent_of`. Dimensions: each one accepted by every term it splits (a `total` term splits only by the period; the period must be accepted by every term), and with a dimension other than the period at least one term not `total`. `top_n` ranks rows by the formula's value; *Other* is recomputed from each term's grouped contributions. Each is a `422` in plain words: `"x" is not one of your terms: a, b`, `Term c is not used in the formula: use it or remove it`, `Two terms are named "a"`, `Missing closing bracket )`, `Use a point for decimals: 0.7`, `The formula ends too early: something is missing at the end`, `Unexpected "x" at position n`, `A calculation's measure is the measure of its first term`, `The filters of a calculation belong to its terms`, `A calculation cannot show a percentage of a dimension`, `<Measure> cannot be a term of a calculation: choose a summed or counted measure`, `With a dimension other than the period, at least one term must be split by it (not use its total)`.
    - Evaluation (server only): per row over each term's value (a term absent from a row counts 0) and for the total over each term's own total (never a sum of rows); `x / 0` is `null` when `x` is not 0 and `0` when it is; an empty value propagates; a non-finite result is `null`. `result: percent` (default) = × 100, unit `percent`; `number` = unit `number`, two decimals.
    - With a capacity term, booking terms are read like Utilisation's booked side (people with capacity only; sites, teams and people from the person), so `booked_days / capacity_days` equals `utilisation`, overall and per site, team, person and period.
    - Permissions, families and archived modes are checked per term; *all time* spans the widest archived mode of the terms.

`shared/metric-matrix.json` is generated from the engine (`metrics.metric_matrix_json()`): per measure `{unit, dimensions, needs, filters, dimension_needs, filter_needs}` (`needs` = the permission key of the measure's family, or `null`; `dimension_needs` / `filter_needs` = the keys a dimension kind or a given filter needs in that family only, on top of the common ones — capacity: `person` / `person_ids` → `absences.view_others` —, `{}` elsewhere), a top-level `needs` map (dimension kinds and filters → key, plus `archived`), `no_percent`, `term_measures` and `formula: {max_terms, max_length, results}` (2.6.0, a calculated widget's measures and limits), `relative_periods`, `grains` and the names `measure_labels`, `dimension_labels`, `filter_labels`, `period_labels`. A query is checked in this order: the measure's needs, then each dimension's and each given filter's (the common need, then the family's), then the archived mode's.

A result is `{unit, dimensions: [{kind, label}], rows: [{keys: [{key, label, color?}], value}], total, truncated, warnings, note?, period: {from, to}, terms?}`; `terms` (a calculated widget only) is each term's total over the period, `[{name, value, unit}]` in term order — the editor shows the formula with these numbers. Rows follow the dimension order (periods chronological, field items in item order, statuses in Kanban order, *Other* last, key `"__other__"`; an empty bucket has the key `null`). A `value` (and the `total`) is `null` when a utilisation has booked time over no capacity or availability (the client shows "–"); with neither it is `0`. Both utilisations and available days keep two decimals. Invalid queries, a missing permission, a period over five years or more than 200 000 fact rows (bookings, absences and equipment bookings; *Narrow the filters*) are `422` with a plain-words `detail`. Stale ids in a stored query (a deleted team, person, project, tag, item or equipment, an equipment type no equipment has) are dropped and listed in `warnings`.

Booked time is planned time: approved bookings only, each clipped to its card, allocation × working days (Monday–Friday minus the bank holidays of the project's site) inside the period; absences and closures do not subtract from booked time. **Capacity** counts every active bookable person (`is_resource`) who is a member of a visible site (every one, site-less included, with `sites.view_all`): weekdays minus the bank holidays of any of their sites, their unavailable absences (a recurring `[R:…]` one on its weekdays only) and the closures that apply to them, × `max_capacity` / 100; the booked side counts only those people's bookings, on projects at the visible sites. **Equipment availability** is the weekdays of every active instrument linked to a visible site minus the bank holidays of its sites and its blocks; equipment booked days are whole working days of the project's site, overlapping bookings (and bookings inside a block) add up, so over 100 % is a conflict; like the capacity side, the booked side of `equipment_utilisation` counts only bookings of projects at the visible sites, so an instrument at a visible site booked by a project at a site the caller cannot see reads lower for them. Capacity and equipment facts load only when a widget of their family asks. Writes broadcast `change:dashboard`; `/query` and `/{id}/data` never broadcast. The routes are What-If-exempt.

A calculated widget, for example the *absorption* of the built-in *Capacity and flows* — weeks booked on customer projects over 70 % of the people's capacity, by month:

```json
{
  "measure": "booked_weeks",
  "dimensions": [{"kind": "period", "grain": "month"}],
  "filters": {"period": {"relative": "this_year"}},
  "formula": {
    "expression": "customer_weeks / (capacity_weeks * 70%)",
    "terms": [
      {"name": "customer_weeks", "measure": "booked_weeks", "filters": {"has_customer": true}},
      {"name": "capacity_weeks", "measure": "capacity_weeks"}
    ],
    "result": "percent"
  }
}
```

Its result carries `"terms": [{"name": "customer_weeks", "value": 116.29, "unit": "weeks"}, {"name": "capacity_weeks", "value": 323.72, "unit": "weeks"}]` beside `total` 51.32.

### Audit log

The audit log (2.4.0) needs `system.audit_log` (administrators by default; 403 otherwise). Rows are immutable; there is no create, update or delete route.

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/t/{slug}/api/audit-log` | Filtered page, newest first: `{items, total, page, page_size}`. Query: `category` (`auth`/`admin`/`access`/`change`), `action` (exact; a trailing `.` makes it a prefix), `outcome` (`success`/`failure`), `actor_user_id`, `q` (substring of actor email or name, subject email, target label; case-insensitive), `ip` (exact), `since` / `until` (`YYYY-MM-DD`, inclusive), `project_id`, `page` (≥ 1, default 1), `page_size` (1–200, default 50). An item is `{id, created_at, category, action, outcome, actor_user_id, actor_email, actor_name, subject_email, target_type, target_id, target_label, project_id, project_name, ip, user_agent, origin, details}` — `details` an object (`reason`, `changes`, `items`, `context`) or null. Rows older than the retention setting are purged first |
| `GET` | `/t/{slug}/api/audit-log/actions` | `{"actions": [...]}`, the distinct action keys present, sorted |
| `GET` | `/t/{slug}/api/audit-log/export` | The same filters as a CSV download (`audit-log.csv`, at most 50 000 rows); the export is itself recorded (`access.audit_log.exported`) |

Retention is the instance setting `audit_log_retention_days` (`PUT /settings/audit_log_retention_days`, `settings.general`; `0`–`3650`, default `365`, `0` keeps every row).

### Real-Time Collaboration

| Method | Endpoint | Description |
|--------|----------|-------------|
| `WS` | `/t/{slug}/ws` | WebSocket for real-time updates and presence |

Presence (who is online, who is viewing a project) is handled entirely over the WebSocket connection — there are no HTTP presence endpoints.

The handshake is refused when the `Origin` header names another site (it must match `Host` / `X-Forwarded-Host` or a `CORS_ORIGINS` entry). Close codes:

| Code | Meaning | Client reaction |
|------|---------|-----------------|
| 4001 | No, invalid or expired session — or the session was revoked | Re-check the session; back to login if gone; no reconnect |
| 4002 | Authentication error | No reconnect |
| 4003 | Origin not allowed, or user disabled | Re-check the session; no reconnect |
| 4004 / 4005 / 4006 | Tenant not found / not active / database not configured | No reconnect |

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/api/ws-debug` | admin (`system.ws_debug`) | WebSocket diagnostics |
| `POST` | `/api/ws-debug/broadcast` | admin (`system.ws_debug`) | Send a synthetic `change:project` event |

Besides the tenant-wide `change:<entity>` events (now also `change:role`, `change:approval_policy` and `change:approval_request`), the server pushes per-user events: `notification:new` and `approval:changed` (to a request's requester and approvers) — hints to refetch, never the data itself.

### Other Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/t/{slug}/api/sites` | List the caller's visible sites |
| `POST` | `/t/{slug}/api/sites` | Create a site (`sites.manage`, like update and delete) |
| `PUT` | `/t/{slug}/api/sites/{id}` | Update a site — an explicit `null` clears `location`, `city`, `country_code` or `region_code`; an omitted field is unchanged |
| `DELETE` | `/t/{slug}/api/sites/{id}` | Delete a site **and its projects** (with their comments and custom-column values); equipment and company events shared with other sites are kept. `409` for the last active site (*The last active site cannot be deleted: add or reactivate another site first*) |
| `GET` | `/t/{slug}/api/skills` | List skills |
| `POST` | `/t/{slug}/api/skills` | Create a skill |
| `PUT` | `/t/{slug}/api/skills/{id}` | Update a skill |
| `DELETE` | `/t/{slug}/api/skills/{id}` | Delete a skill |
| `GET` | `/t/{slug}/api/settings` | Get instance settings; the [known keys](#instance-settings) without a stored value are returned with their default |
| `PUT` | `/t/{slug}/api/settings/{key}` | Update one setting (`settings.general`; `project_field_labels`, `project_fields_hidden`, `volume_decimals` and `project_tooltip_rows` — saved by Settings → Project fields — also accept `project_fields.manage`). A known key is validated (`422` `Invalid value for <key>`) and stored in canonical form; `{"value": null}` deletes it, so the default applies again (the response carries the default). Other keys are stored as given |
| `GET` | `/t/{slug}/api/users` | List users at the visible sites (`users.view`); responses carry `role` (the key), `role_name` and `is_resource` |
| `POST` | `/t/{slug}/api/users` | Create a user (`users.create`; optional `team_ids`; optional `is_resource`, default `true` unless the role is `admin`). A `role` other than `user` also needs `users.change_role` and must be within the caller's own permissions (`403`); an unknown role key is `404`, a malformed one `422` |
| `PUT` | `/t/{slug}/api/users/{id}` | Update a user — one key per kind of change: profile (incl. `is_resource`), sites, teams, skills `users.edit`; an admin target `users.edit_admins`; another user's email or password `users.edit_credentials`; `role` `users.change_role` (both the old and the new role must be within the caller's); `active` `users.toggle_active`. Nobody changes their own role or deactivates themself (`400`); the last active admin stays one (`400`). `team_ids`, when given, replaces the memberships |
| `DELETE` | `/t/{slug}/api/users/{id}` | Delete a user (`users.delete`) |
| `GET` | `/t/{slug}/api/predefined-phases` | List predefined phases |
| `POST` | `/t/{slug}/api/predefined-phases` | Create a predefined phase |
| `PUT` | `/t/{slug}/api/predefined-phases/{id}` | Update a predefined phase |
| `DELETE` | `/t/{slug}/api/predefined-phases/{id}` | Delete a predefined phase |
| `GET` | `/t/{slug}/api/notes` | List notes |
| `POST` | `/t/{slug}/api/notes` | Create a note |
| `DELETE` | `/t/{slug}/api/notes/{id}` | Delete a note |

#### Instance settings

The admin defaults and feature switches set in [Settings → Features & defaults](../user-guide/settings.md#features-defaults), the built-in project field settings of [Settings → Project fields](../user-guide/settings.md#project-fields), and the General settings the server knows ([Settings → General](../user-guide/settings.md#display-settings)):

| Key | Stored value | Default | Effect |
|-----|--------------|---------|--------|
| `gantt_default_panel` | `none`, `staff` or `equipment` | `none` | Resource panel opened with the Gantt chart |
| `staff_panel_default_skills` | JSON array of unique positive skill ids, at most 500, stored compact (`[1,2]`) | `[]` | Initial skill filter of the Staff panel below the Gantt (the standalone view opens unfiltered) |
| `equipment_panel_default_types` | JSON array of unique equipment type names, trimmed, 1–100 characters each | `[]` | Initial type filter of the Equipment panel below the Gantt (the standalone view opens unfiltered) |
| `kanban_enabled` | `true` or `false` | `true` | `false` takes `views.kanban` away from everyone |
| `nager_enabled` | `true` or `false` | `true` | `false` stops the holiday refresh (`409`) and the automatic fetch on site create/update |
| `new_project_preselect_phases` | `true` or `false` | `true` | Whether the New Project dialog pre-selects the active predefined phases |
| `gantt_completion_badges` | `true` or `false` | `true` | `false` hides the completion (%) badges on the Gantt rows |
| `project_field_labels` | JSON object, keys among `customer`, `sales_pm`, `volume`, `confirmed`, labels trimmed to 1–60 characters, stored compact in that key order (`{"customer":"Client"}`) | `{}` | Instance-wide labels of the built-in project fields ([Settings → Project fields](../user-guide/settings.md#project-fields)) |
| `project_fields_hidden` | JSON array, entries among `customer`, `sales_pm`, `volume` (`confirmed` → `422`), stored in that order | `[]` | Built-in project fields hidden from the dialog and the views; their values stay stored and writable |
| `volume_decimals` | `any`, `0`, `1`, `2` or `3` | `1` | Volume's Format: `volume` is rounded half-up to it on project create and update, and in the site export; `any` keeps it as sent. Stored volumes are not rewritten when it changes |
| `project_tooltip_rows` | JSON array of row keys among `customer`, `pm`, `sales_pm`, `volume`, `confirmed`, `tags`, `period`, `completion`, `work_days`, `total_days`, `staff` and positive project field ids (at most 500), stored keys first in that order then ids ascending, each once | `["customer","pm","confirmed","tags","period","completion","work_days","total_days","staff"]` | The rows the Gantt's Shift-hover details of a project bar show (2.3.0). Field ids are not checked for existence |
| `audit_log_retention_days` | a whole number from `0` to `3650` | `365` | How long audit-log entries are kept, in days; `0` = indefinitely (2.4.0) |
| `show_weekends` | `true` or `false` | `true` | `false` hides the Saturday and Sunday columns of the timelines (display only) |
| `weekend_working_days` | `true` or `false` | `false` | *Weekends are working days* (2.5.0): `true` counts Saturday and Sunday as working days in the dashboards, capacity and availability. Not a switch: only a stored `true` turns it on |
| `help_url` | an absolute `http://` or `https://` address with a host, no `user:password@`, whitespace or control character, at most 2000 characters (a query and a fragment are fine) | `https://docs-milestone.verdet.me/` | Where **Help** in the user menu opens (2.6.0: a self-hosted manual, or its PDF on a file share): stored exactly as sent, trimmed, and opened as is with nothing appended; anything else — `javascript:`, `data:`, a scheme-less value — is `422` |

Booleans also accept `1`/`0`, `yes`/`no` and `on`/`off` (any case) and are stored as `true`/`false`; a switch counts as on unless its value is exactly `false` — except `weekend_working_days`, on only when exactly `true`. Only the shape is validated: ids of deleted skills and names of renamed types are accepted and ignored by the client. A change broadcasts `change:settings`.

### Permissions & Roles

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/t/{slug}/api/permissions` | user | The catalogue, grouped for the role matrix |
| `GET` | `/t/{slug}/api/roles` | user | Every role, in display order |
| `GET` | `/t/{slug}/api/roles/{id}` | user | One role (`404` if missing) |
| `POST` | `/t/{slug}/api/roles` | admin role | Create a role → `201` |
| `PUT` | `/t/{slug}/api/roles/{id}` | admin role | Partial update; `permissions`, when given, replaces the matrix |
| `DELETE` | `/t/{slug}/api/roles/{id}` | admin role | Delete a custom role → `204` |

`GET /permissions` returns `{groups: [{name, permissions: [{key, label, description, approvable, locked, defaults: {superuser, user}}]}], pm_bundle: [...]}`. A role is `{id, key, name, description, is_system, sort_order, permissions: {key: "allow" | "approval"}, user_count}`; a key that is absent is denied. The Administrator role lists every key as `allow`.

```
POST /t/{slug}/api/roles
Content-Type: application/json

{
    "key": "team_lead",
    "name": "Team Lead",
    "description": "Leads a lab team",
    "permissions": {"projects.view": "allow", "projects.create": "allow", "assignments.self_create": "approval"}
}
```

| Status | When |
|--------|------|
| `400` | Key already taken (system keys included); name blank or already taken (case-insensitive) |
| `403` | Editing the Administrator role (`Administrator permissions cannot be edited`); deleting a system role; caller is not an administrator |
| `404` | Unknown role id |
| `409` | Deleting a role users still hold (`N users hold this role. Give them another role first.`) |
| `422` | Key not matching `^[a-z][a-z0-9_]{1,19}$`; a `PUT` with a different `key` (keys never change); unknown permission (`Unknown permission: x`); `approval` on a key that is not an own-booking key; a locked key changed (`Permission is locked: x` — `projects.view` is always `allow`, `roles.manage` is the Administrator's alone); a mode other than `allow` / `approval` |

Role writes are configuration: they bypass What-If queuing and broadcast `change:role`, which makes open clients re-read `/auth/me`.

### Approval Policies

Who approves each own-booking action. Administrators can always approve, whatever the policy says.

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/t/{slug}/api/approval-policies` | user | One entry per approvable action, in catalogue order: `{action, label, pm_approves, role_ids}` |
| `PUT` | `/t/{slug}/api/approval-policies/{action}` | admin role | Replace the policy — `{pm_approves, role_ids}` (both required) |

`action` is `assignments.self_create`, `assignments.self_update` or `assignments.self_remove`; an unknown action or role id is `404`. A missing policy row reads as the default: the project's manager approves, no roles.

### Approval Requests

Own-booking requests are filed by the assignment and Kanban routes (`202`, see [Assignments](#assignments)); these routes read and decide them.

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/t/{slug}/api/approval-requests?scope=&status=&limit=` | user | `scope=mine` (default: the caller's requests), `to_decide` (pending requests the caller may decide) or `all` (every request at the visible sites; needs `approvals.view_all`, `403` otherwise); newest first |
| `GET` | `/t/{slug}/api/approval-requests/{id}` | user | One request — for its requester, an eligible approver or an `approvals.view_all` holder; `404` for anyone else |
| `POST` | `/t/{slug}/api/approval-requests/{id}/approve` | eligible approver | Apply the booking — body `{note?}` (the decision note). A create request's own `note` is then added to the booking's comment thread as the requester's comment (when they hold `kanban.comment`) |
| `POST` | `/t/{slug}/api/approval-requests/{id}/reject` | eligible approver | Reject — body `{note?}` (the reason the requester sees) |
| `POST` | `/t/{slug}/api/approval-requests/{id}/cancel` | requester or admin | Withdraw a pending request |

A request: `{id, action, status, close_reason, requester_id, requester_name, project_id, project_name, level, target_id, target_name, assignment_id, requested, previous, note, decided_by, decided_by_name, decided_at, decision_note, superseded_by_id, created_at, updated_at, can_decide}`. `level` is `project`, `phase` or `subphase`; `requested` / `previous` hold `{allocation, start_date?, end_date?}`.

**Statuses**: `pending` → `approved`, `rejected`, `cancelled`, `superseded` (the requester changed it before a decision) or `expired`, with `close_reason` one of `target_deleted`, `requester_inactive`, `permission_lost`, `overtaken`, `duplicate`. Approving a create request whose requester is no longer bookable as a resource (`is_resource` false) closes it `expired` with `permission_lost` (`409`); update and removal requests of such a requester stay approvable.

**Eligible approvers** are resolved live: administrators; the project's manager when the policy's `pm_approves`; holders of the policy's roles — active, able to see the project's site, and never the requester.

| Status | When |
|--------|------|
| `403` | Deciding your own request (`You cannot approve your own request`); not an eligible approver; cancelling someone else's request without being an admin |
| `404` | Unknown request, or one the caller may not see |
| `409` | The request is no longer pending — `{detail: "Request already <status>", status}`; or approving found that the booking can no longer apply, which closes it — `{detail, status: "expired", close_reason}`; or the stored requested values are not valid for the request's level (`The requested values are not valid — reject the request instead`), which leaves the request pending |
| `422` | `note` longer than 2000 characters; an unknown `scope` |

Every transition notifies (`approval_requested` to the approvers, `approval_decided` to the requester), broadcasts `change:approval_request` (approve and reject also `change:staff_assignment`) and pushes `approval:changed` to the requester and the approvers.

## Admin API Routes

Admin routes are at `/api/admin/`. Login is throttled like the tenant login (scope `admin`). An admin with `must_change_password` gets `403` from every route except `POST /api/admin/auth/change-password` and `GET /api/admin/auth/me`. Roles are validated (`admin` / `superadmin`), and tenant `status` must be one of `pending`, `active`, `suspended`, `archived`; status changes, edits and deletion take effect immediately (tenant cache entry dropped, pool closed).

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/admin/auth/login` | Admin login |
| `POST` | `/api/admin/auth/change-password` | Change own password (min 8 characters) |
| `GET` | `/api/admin/tenants` | List tenants |
| `POST` | `/api/admin/tenants` | Create tenant |
| `PUT` | `/api/admin/tenants/{id}` | Update tenant |
| `DELETE` | `/api/admin/tenants/{id}` | Delete tenant |
| `GET` | `/api/admin/organizations` | List organizations |
| `POST` | `/api/admin/organizations` | Create organization |
| `GET` | `/api/admin/users` | List admin users |
| `GET` | `/api/admin/stats` | System statistics |

## Request & Response Examples

### Create a Project

```
POST /t/{slug}/api/projects
Content-Type: application/json

{
    "name": "New Drug Formulation",
    "start_date": "2026-05-01",
    "end_date": "2026-09-30",
    "confirmed": true,
    "site_id": 1,
    "project_manager": "Dr. Smith",
    "customer": "PharmaCorp",
    "predefined_phase_ids": [1, 2, 3]
}
```

### Update a Phase (with Dependencies)

```
PUT /t/{slug}/api/phases/42
Content-Type: application/json

{
    "name": "Analytical Development",
    "start_date": "2026-06-01",
    "end_date": "2026-07-15",
    "dependencies": [
        {"id": 41, "type": "FS"},
        {"id": 38, "type": "SS"}
    ]
}
```

## Health Check

```
GET /health
GET /api/health
```

Both endpoints return identical content. They require **no authentication** and are safe for load-balancer probes.

```json
{
    "status": "ok",
    "mode": "multi-tenant",
    "version": "1.0.20",
    "backend": "python-fastapi",
    "default_tenant": "demo",
    "timestamp": "2026-05-06T12:34:56.789012",
    "database": "connected"
}
```

The `version` field is read at startup from the repo-root `/VERSION` file (see [Contributing — Versioning & Changelog](contributing.md#versioning-changelog)). If the database is unreachable the response is still returned with `status: "ok"` but `database` is `"error"` — useful for distinguishing process-level failure from DB-level failure in monitoring. The driver error itself is only written to the server log, since the endpoint is public.
