# Settings & Configuration

All administration happens in one **Settings** window. Open it from the **Settings** entry in the **Admin** section of the sidebar — the only admin entry there. The window lists its sections on the left, grouped by topic, and shows the selected section on the right.

!!! note "What-If mode"
    Settings is unavailable while a [What-If](what-if-planning.md) plan is open — the entry is disabled with an explanation. Apply or discard the plan first.

![Settings window — instance title, theme picker, branding logos, and display defaults](../assets/screenshots/settings-modal.png){ loading=lazy }

## Settings Sections

| Group | Section | What it manages | Who sees it (default roles) |
|-------|---------|-----------------|-------------|
| General | [General](#general) | Instance title, theme, logos, display defaults; the [audit log](#audit-log) and its retention under *Data management* | Admin (Superuser: theme only) |
| | [Features & defaults](#features-defaults) | What the Gantt opens with, the panels' default filters, the Kanban board, the bank-holiday import, phase pre-selection, where Help opens | Admin |
| | [Roles](#roles-permissions) | Roles and their permissions; who approves own bookings ([Approvals](#approvals)) | Admin |
| Sites & calendar | [Sites](#sites) | Locations, country/region, site Excel export | Admin |
| | [Teams](#teams) | Teams per site, their members; the header team filter | Admin, Superuser |
| | [Bank holidays](#bank-holidays) | Public and custom holidays per site | Admin, Superuser |
| | [Company events](#company-events) | Audits, meetings and site closures on one or more sites | Admin, Superuser |
| People | [Users](#user-management) | Accounts, roles, sites, skills | Admin, Superuser |
| | [Skills](#skills-management) | Skill tags for staff | Admin, Superuser |
| | [Absence types](#absence-types) | Categories of time off, shared by all sites | Admin |
| Resources | Equipment | Lab equipment on one or more sites — see [Equipment Booking](equipment-booking.md#managing-equipment) | Admin, Superuser |
| | [Equipment types](#equipment-types) | Equipment categories | Admin, Superuser |
| Projects | [Predefined phases](#predefined-phases) | Phase templates for new projects | Admin, Superuser |
| | [Project fields](#project-fields) | The built-in project fields' labels, your own dropdown, text, number and switch fields, and the rows of the Gantt's Shift-hover details | Admin |
| | [Tags](#tags) | Project tags and the sites they apply to | Admin |
| Integrations | SSO | Microsoft Entra single sign-on for this workspace, with a Test configuration button for the entered values and a typed confirmation before a change to live sign-in settings — see [Organization & SSO](../admin-guide/organizations-sso.md#configuring-sso-in-milestone) | Admin |

Each person only sees the sections their role's [permissions](#roles-permissions) let them change — with the default roles, **superusers** see General (theme only), Teams, Bank holidays, Company events, Users, Skills, Equipment, Equipment types and Predefined phases. Someone whose role grants none of these sections has no Settings entry; they manage their own time off from [My absences](vacations.md#my-absences) in the user menu.

!!! note "Unsaved changes"
    If you switch section or close the window while a form holds unsaved input — in **General**, **Features & defaults**, **Roles**, **Users**, **Equipment**, **Sites**, **Teams**, **Skills**, **Bank holidays**, **Company events**, **Absence types**, **Equipment types**, **Project fields** (an unfinished add or edit only: its labels and switches apply as you change them) or **Tags** — Milestone asks before discarding it. Clicking outside the window never closes it.

Saving is protected against double submission: pressing Enter twice or double-clicking a Save, Add or Delete button runs the action only once.

Some sections link to each other: **Manage Types** in Equipment opens Equipment types, **Manage Skills** in Users opens Skills, and the bank-holiday status in a site's form links to Bank holidays for that site.

---

## General

The **General** section holds the theme picker and, for roles with **Edit instance settings** (admins by default), the instance-wide settings. Everyone else only sees **Appearance** (the theme family of their own browser).

### Instance Settings

- **Application Title** — Name displayed in the header and browser tab (e.g., "ACME R&D Planner")

### Branding & Themes

- Choose from available **theme families** (color schemes) — applied immediately and saved in this browser only
- Toggle **light/dark mode** using the sun/moon icon in the header
- Upload custom logos for dark and light themes (drag-and-drop or click to browse)
- Click **Remove** to revert to the default Milestone logo

![The Gantt chart in dark mode](../assets/screenshots/dark-theme.png){ loading=lazy }

### Display Settings

| Setting | Description |
|---------|-------------|
| Default View | Initial timeline granularity: Week, Month, Quarter, or Year |
| Week Starts On | Monday or Sunday |
| Show Weekends | Display Saturday and Sunday columns in the timeline (display only: whether they count as working days is the next setting). Off, a bar dragged on the Gantt chart [moves by weekdays](gantt-charts.md#moving-with-the-weekends-hidden) and keeps its width |
| Weekends are working days | Count Saturday and Sunday as working days in dashboards, capacity and availability. Off by default: Monday to Friday only |
| Auto-expand Projects | Automatically expand all projects on load |

**Weekends are working days** decides one rule everywhere a day is counted: the [dashboards](dashboards.md#what-the-numbers-mean) (booked days and weeks, capacity, utilisation, equipment availability), the Staff & Calendar workload blocks and *X% available* badges, the resource panel cards and the Gantt's Shift-hover *Work days*. Off, a booking across a weekend books nothing on Saturday and Sunday (the heatmap leaves them blank, a staff card reads *Weekend* on those days) and a week has 5 working days; on, every day counts and a week has 7. Bank holidays, absences and closures still take their days off either way. It is saved with **Save Changes**, like the other General settings.

![Settings → General, Display and Gantt Chart: Default View and Week Starts On, then Show Weekends (on) and Weekends are working days (off) with their hints, and Auto-expand Projects](../assets/screenshots/settings-general-gantt.png){ loading=lazy }

### Audit Log Retention

**Audit log retention** (under *Data management*, below the [Audit log](#audit-log) row) sets how long [audit log](../admin-guide/audit-log.md#retention) entries are kept: a whole number of days from 0 to 3 650, default 365. The **Keep audit entries indefinitely** switch sets it to 0. Like the other General settings it is saved with **Save Changes**.

![Settings → General, Data management: the Audit log row with its Kept 365 days hint and Open audit log button, the Retention period (days) field set to 365 with its hint, and the Keep audit entries indefinitely switch](../assets/screenshots/settings-general-retention.png){ loading=lazy }

---

## Features & defaults

**Settings → Features & defaults** (roles with **Edit instance settings** — admins by default) sets what everyone in the workspace starts with and turns whole features on or off. Change the controls and click **Save Changes**; **Reset** discards the unsaved changes.

![Settings → Features & defaults — the Gantt panel, the default filters and the feature switches](../assets/screenshots/defaults-settings.png){ loading=lazy }

| Setting | What it does | Default |
|---------|--------------|---------|
| **Open the Gantt with** | *Nothing*, *Staff panel* or *Equipment panel*: the [resource panel](gantt-charts.md#resource-panels) docked under the Gantt chart each time someone opens it — for everyone who may see that panel (whoever may open the Staff & Calendar view, or the Equipment view). They can close it for the rest of their visit. *Nothing* leaves each browser's own choice | Nothing |
| **Staff panel skills** | The Staff panel below the Gantt chart opens showing only people with one of the ticked [skills](#skills-management); the Staff view opens unfiltered. None ticked shows everyone | None |
| **Equipment panel types** | The Equipment panel below the Gantt chart opens showing only the ticked [equipment types](#equipment-types); the Equipment view opens unfiltered. None ticked shows all equipment | None |
| **Kanban board** | Turns the [Kanban board](kanban-board.md) on or off for the whole workspace | On |
| **Bank-holiday import (Nager)** | Turns the automatic [public-holiday fetching](#automatic-fetching) on or off | On |
| **Pre-select predefined phases in new projects** | Whether a new project starts with every active [predefined phase](#predefined-phases) selected, or with none | On |
| **Documentation URL** | Where **Help** in the user menu opens: any web address, for example your own copy of the manual (see [Hosting the Documentation](../admin-guide/hosting-the-documentation.md)) or the manual's PDF on SharePoint; clear the field and save to go back to the public manual | `https://docs-milestone.verdet.me/` |
| **Show completion badges in the Gantt** | Whether the project, phase and subphase rows of the Gantt chart show their completion badge (*40%*). Off hides the badges only: the bars stay filled to their completion, and the progress slider stays available through **Set progress…** in a phase's or subphase's right-click menu | On |

The default filters are a starting point, not a restriction: people change them as usual, and the default applies again the next time the panel below the Gantt chart opens. The standalone Staff and Equipment views always open unfiltered. A skill that was deleted or an equipment type that was renamed is shown as *(no longer exists)* so you can untick it; until then it is simply ignored.

**With the Kanban board off**, nobody sees the board or its sidebar entry, whatever their role — administrators included — and it takes effect for people already signed in without a new login. Card comments stay stored and can still be read and added from the assignment dialog of a booking on the card ([My Work](my-work.md#comments-on-a-booking)); the board shows them again when it is turned on. [My Work](my-work.md) keeps working (its card links become plain text), and card notifications open the project on the Gantt chart instead. Turning the board off does not change any role: the [permission matrix](#the-permission-matrix) still shows the **Kanban board** permission as configured.

**With the bank-holiday import off**, the **Refresh from Nager** button, the site form's **Refresh** button and its *Last updated* line disappear, and setting or changing a site's country no longer fetches holidays. The holidays already imported stay, and you can still add, edit, delete and [import](#importing-holidays-from-a-calendar-file) holidays by hand.

**Documentation URL** takes a web address starting with `http://` or `https://` — `https://intranet.example.com/milestone-docs/`, or a SharePoint link to the manual's PDF with its `?…` and `#page=…` — without spaces or a user name and password, up to 2000 characters; anything else is refused with a message under the field and nothing is saved. It is stored and opened exactly as you entered it: nothing is added, so Help always opens that one address, whatever view you are in. *How calculations work* in the dashboard widget editor opens it too (with the public manual, that link goes to its chapter on calculated widgets). The change reaches everyone's open Milestone tabs without a reload.

**With phase pre-selection off**, the **New Project** dialog shows the predefined phases with none selected; click the ones the project needs. The phases you pick are created spread over the project's dates, as before.

---

## Roles & Permissions

What each person may do in Milestone is decided by their **role**. A role is a named set of permissions — one entry per thing you can do, such as *Create projects*, *Book equipment on projects* or *See colleagues' absences*. Open **Settings → Roles** (administrators only). The section has two tabs: **Roles** and [Approvals](#approvals).

The **Roles** tab lists every role with its description and how many users hold it. The three built-in roles carry a **System** badge.

![Settings → Roles: the User role's permission matrix with Allow, Needs approval and Deny chips; the three own-booking permissions are set to Needs approval](../assets/screenshots/roles-settings.png){ loading=lazy }

### The Built-in Roles

| Role | What it can do by default |
|------|---------------------------|
| **Administrator** | Everything, at every site. Its permissions cannot be edited and it cannot be deleted, so there is always someone who can manage roles |
| **Superuser** | Plans projects, people and equipment at the sites they belong to: creates, edits, archives, deletes, imports and exports projects, assigns anyone, books equipment, manages colleagues' absences, staff notes, equipment, bank holidays, company events, teams, skills and phase templates, views and edits non-admin users, exports the site, uses What-If, builds and shares dashboards |
| **User** | Sees the plan at their sites, books their own time, manages their own absences, comments on Kanban cards and bookings and moves the cards they are assigned to |

Both the Superuser and the User role can **act as project manager**: on a project where they are the *Project Manager*, they edit the project, archive it, assign people, book equipment, move cards and set column values — but never delete, create, import or export projects.

The defaults of Superuser and User match what these roles could do before roles became editable, so upgrading changes nothing for existing accounts — except that superusers now work only at the sites they belong to (see [Who sees which sites](#who-sees-which-sites)). An administrator can change the permissions of Superuser and User, but not delete them.

### Adding a Role

1. Click **Add role**
2. Type a **Name** (for example *Team Lead*) and an optional **Description**. The role's **key** — the short identifier stored on each account — is derived from the name and shown under the field (*Team Lead* → `team_lead`). It cannot be changed later; renaming the role keeps the key
3. Set the permissions in the matrix (a new role starts with nothing but *View projects and Gantt*)
4. Click **Create role**

Click the **edit icon** to change a role, then **Save Changes**. Custom roles can be deleted with the **delete icon** or **Delete role** in the form, after a confirmation — but only while nobody holds them: give those people another role first.

### The Permission Matrix

Permissions are grouped by topic: *Projects*, *Staff assignments*, *Equipment bookings*, *Kanban*, *Custom columns*, *Absences*, *Staff notes*, *Equipment*, *Calendar*, *Sites*, *Teams*, *Users*, *Skills*, *Project configuration*, *Instance settings*, *Roles and approvals*, *Views and tools* and *Dashboards*. Each row shows what the permission allows and three choices:

- **Allow** — the role may do it
- **Needs approval** — only on the three own-booking permissions (*Book myself*, *Change my allocation / dates*, *Remove my booking*): people with the role can ask, and the booking waits for an approver (see [Approvals](#approvals))
- **Deny** — the role may not; the matching buttons and menu entries are hidden or disabled

Rows marked **Locked** cannot be changed: *View projects and Gantt* is always allowed, and *Manage roles and approval policies* belongs to the Administrator role alone.

A change applies to everyone holding the role on their next action — nobody has to sign out, and open windows pick up the new permissions straight away.

Some permissions worth knowing:

| Permission | What it does |
|-----------|--------------|
| **See all sites** | Every active site is visible. Without it, a person sees and works only at the sites they belong to. Administrators only, by default |
| **Act as project manager** | The project-manager rights described above, on the projects the person manages |
| **Assign and manage anyone** | Book, change and remove anyone's assignments. People with it (and project managers on their projects) never need approval for their own bookings |
| **See colleagues' absences** | See the absences of people at your sites; without it, only your own |
| **Change user roles** | Give people a role — but only a role whose permissions you hold yourself |
| **Kanban board**, **Dashboards**, **Staff & Calendar**, **Equipment view**, **Cross-site view**, **Archived projects** | Show the matching view in the sidebar; without them it is hidden. **Staff & Calendar** and **Equipment view** also decide who may dock that view as a [panel below the Gantt chart](gantt-charts.md#resource-panels). **Dashboards** (Superuser and User by default) opens the [Dashboards](dashboards.md) view with the dashboards shared with the role or with everyone |
| **Manage dashboards** | Create, edit, share and delete your own [dashboards](dashboards.md#building-a-dashboard). Superuser by default; administrators may change or delete any dashboard |
| **What-If mode** | Show the What-If toggle on the Gantt chart |
| **Audit log** | Open the [audit log](../admin-guide/audit-log.md) from **Settings → General → Data management**. Administrators only, by default; grant it to a compliance role without making anyone an administrator |

### Who Sees Which Sites

A role without **See all sites** limits its holders to the sites in their account: the site selector lists only those, and every project, person, piece of equipment, holiday and event elsewhere stays out of reach — also for editing. The **Cross-Site** view needs at least two visible sites; with one it is not listed. It shows the real names and customers of every visible site's projects — the sites a user cannot see stay out of it.

### Giving People a Role

Roles are given in [Users](#user-management). Nobody can raise someone above themselves:

- The role list only offers roles whose permissions you hold yourself; the others are disabled with *(more than your role)*, and the Administrator role with *(admin only)*
- You can only change the role of someone whose current role grants no more than yours
- Nobody can change their own role, and the last active administrator cannot be demoted, deactivated or deleted
- A role other than the default *User* needs **Change user roles**; with **Create users** alone, new accounts get the User role

A custom role can also be the default role of accounts created by [single sign-on](../admin-guide/organizations-sso.md#configuring-sso-in-milestone).

---

## Approvals

When a role has **Needs approval** on an own-booking permission, people with that role can still book themselves, but the booking waits for someone to approve it. The **Approvals** tab of **Settings → Roles** decides who that is.

There is one card per action — **Book myself**, **Change my allocation / dates** and **Remove my booking**:

- **The project's manager can approve** — the *Project Manager* of the project the booking is on
- **Roles that can approve** — tick the roles whose holders may approve. The Administrator role is always ticked: administrators can approve every request

![Settings → Roles → Approvals: for 'Book myself', the project's manager can approve and the Team Lead role is ticked; administrators are always listed as approvers](../assets/screenshots/approvals-settings.png){ loading=lazy }

If neither the project's manager nor any role is set, a warning says that only administrators can approve these requests. Click **Save Changes** on the card to apply it. An approver must be able to see the project's site, and nobody approves their own request.

### What Happens to a Request

1. The person books themself as usual — the button reads **Request to assign me**, **Request to join**, **Request change** or **Request removal** — and sees *Sent for approval*
2. A new booking appears at once as a dashed row with a **Pending approval** badge (a change shows *Change pending* with the old and new values, a removal *Removal requested*). Hovering the badge shows who can approve it. A pending booking does **not** count towards anyone's workload until it is approved
3. The approvers get a notification and find the request in [My Work](my-work.md) under **My Approvals**. They can also approve or reject it from the booking's right-click menu in the Gantt chart or from the Kanban card. Rejecting can include a reason
4. The requester is notified of the decision and sees the outcome under **My requests**. Until then they can **Cancel request**

A request also closes on its own when it can no longer apply — the card or project was deleted, the requester's account was deactivated or lost the right to book themself there, someone changed the booking in the meantime, or the person is already booked there. The requester sees why under **My requests**.

---

## Audit Log

The audit log is not in the section list: open **Settings → General**, scroll to **Data management** and click **Open audit log** on the **Audit log** row (it shows the current retention, *Kept 365 days* or *Kept indefinitely*). The log takes the place of the General form; **Back to General** returns to it, with any unsaved General changes still there. It lists every sign-in, failed attempt, administrative change, export and project or booking change, with who did it, from which IP address and where. Filter by category, outcome, action, actor, IP address and dates, open an entry for its before/after changes, and export the filtered list to CSV. The row needs the `system.audit_log` permission (admins by default; grant it to a role in **Settings → Roles** — a role holding only that permission still opens Settings, at General). The full description is in the [Audit log](../admin-guide/audit-log.md) admin guide.

---

## Sites

Sites represent your organization's physical locations. Projects, staff, equipment, and holidays are all scoped to sites. Open **Settings → Sites** (Admin only) to manage them.

![Sites list with edit and Excel-export actions](../assets/screenshots/manage-sites.png){ loading=lazy }

### Creating a Site

1. Open **Settings → Sites**
2. Enter a site name in the text field (e.g., "Winterthur HQ")
3. Click **Add site** (or press Enter) — the site is created with minimal fields
4. Click the **edit icon** (pencil) on the new site to open its details form

### Editing a Site

![Site details form with country and region fields and the bank-holiday status](../assets/screenshots/site-edit-modal.png){ loading=lazy }

The site details form has these fields:

| Field | Description | Example |
|-------|-------------|---------|
| **Site Name** | Display name (required, must be unique) | Winterthur HQ |
| **City** | City location | Winterthur |
| **Country** | Country from grouped dropdown (Europe, Americas, Asia & Pacific, Africa & Middle East) | Switzerland (CH) |
| **Region/State Code** | Sub-region for holiday filtering — varies by country | ZH (Zurich), HE (Hesse), BY (Bavaria) |
| **Active** | Checkbox — inactive sites are hidden from the site selector | Checked |

Click **Save Changes** to save, or **Back** to return to the list. Emptying **City**, **Country** or **Region/State Code** and saving clears the value.

!!! tip
    Setting the **Country** enables automatic bank holiday fetching. Adding a **Region/State Code** filters holidays to your specific region (e.g., canton-specific holidays in Switzerland).

### Site Selector

The **site selector** dropdown in the header filters everything to the selected site:

- Projects visible on the Gantt chart
- Staff in the Staff & Calendar view
- Equipment in the Equipment View
- Bank holidays and company events on the timeline
- Custom columns

People whose role has **See all sites** (administrators by default) see every active site; everyone else only the sites they are assigned to.

- When the site has teams, the [team filter](#team-filter) next to the site selector narrows the views further to one or more teams.

!!! note "Sites are an access boundary"
    Without **See all sites**, a person reads and changes only the data of the sites they belong to — projects, assignments, absences, equipment, holidays, events and teams alike. Switching the site selector never reaches beyond them. See [Who Sees Which Sites](#who-sees-which-sites).

### Deactivating and Deleting a Site

To hide a site from the site selector while keeping its data, untick **Active** in its form. To **delete** a site, click the bin on its row (people who may manage sites) and type the site's name to confirm. Deleting a site **cannot be undone**: it deletes all of its projects — with their phases, subphases, bookings, equipment bookings, comments and custom-column values —, its bank holidays, closures and events, its teams and their memberships, equipment linked only to this site, and tags or dropdown-field items limited to it. Equipment and company events shared with other sites stay on those sites. People assigned only to this site keep their account but no longer see its data. The last active site cannot be deleted: add or reactivate another site first. Everyone signed in sees the site disappear straight away; someone who was looking at it moves to their first remaining site.

!!! danger
    Deleting a site is irreversible and removes all data associated with it. To keep its projects, move them to another site first, or deactivate the site instead.

---

## Teams

A team is a group of people within **one** site — a lab, a department, a shift. Teams let everyone narrow the views to the work and people they care about, and let you limit tags, dropdown-field items, equipment and company events to some teams of a site. Open **Settings → Teams** (Admins, and Superusers for the sites they belong to).

Pick the **Site** at the top; the list shows that site's teams with their colour, description, number of members and an **Inactive** badge where it applies.

![Settings → Teams for the Winterthur site, listing Analytical Lab and Process Development with member counts and an inline add field](../assets/screenshots/settings-teams.png){ loading=lazy }

### Creating a Team

1. Choose the **Site**
2. Type a name in **New team name** (names are unique within a site)
3. Click **Add team** (or press Enter) — the team is created, active and without members
4. Click the **edit icon** (pencil) to fill in the rest

### Editing a Team

| Field | Description |
|-------|-------------|
| **Name** | Required, unique within the site |
| **Description** | Optional free text |
| **Color** | Shown as a dot next to the team in lists and the team filter |
| **Active** | An inactive team is no longer offered in the header team filter or in new selections |
| **Members** | Open the dropdown, search and tick the people of the site who belong to the team (Enter ticks the highlighted person and keeps the list open). The chosen members are listed under it, each with a **×** to remove them. A member must belong to the team's site; someone can be in several teams |

Click **Save Changes** to save, or **Cancel** to go back without saving. The teams a person belongs to are shown, read-only, in the **Teams** column of [Users](#user-management). Removing a site from a person also removes them from that site's teams.

!!! note "Inactive teams still count"
    Deactivating a team does not lift what it scopes. Projects, tags, equipment and company events keep their link to it, and a closure limited to it still takes out its members. Only the header team filter leaves inactive teams out — so equipment limited to an inactive team alone is hidden under any team filter and shown under **Whole site**. An inactive team stays listed in a dialog while it is ticked there, so you can untick it.

### Deleting a Team

Click the **delete icon** and confirm. The team's members, projects, tags, equipment and company events keep working without it; anything that was limited to that team alone becomes whole-site again. Deleting is refused while a project of the team carries a [tag](#tags) or a [dropdown-field item](#project-fields) that is also limited to other teams of the site and the project is in none of them — it would be left with a tag or item it no longer qualifies for. Add the project to one of the other teams, or widen the tag or item, then delete the team. Deleting a site deletes its teams.

### Team Filter

The **team filter** sits in the header next to the [site selector](#site-selector). It only appears when the current site has active teams. Open it and tick:

![The header team filter open on the Gantt chart, offering Whole site, Analytical Lab, Process Development and (No team)](../assets/screenshots/team-filter.png){ loading=lazy }

- **Whole site** — no filter (the default)
- one or more **teams** — what belongs to any of them
- **(No team)** — projects and people without a team; combines with the teams you ticked

**Clear** goes back to the whole site. The button shows the current choice, for example *Analytical Lab* or *2 teams + no team*. The choice is remembered **per site in this browser**, like the project filter, and does not change what other users see.

The filter narrows:

- the Gantt chart, the Kanban board and the archived projects (projects of the ticked teams)
- the sidebar statistics and the Staff and Equipment resource panels
- the Staff and Equipment views
- the project-manager list in the project dialog, and the staff, equipment and equipment-block pickers — a person or item already selected in the dialog stays listed
- in the [Cross-Site view](cross-site-view.md), the current site's lane only
- the options of the [project filter](gantt-charts.md#filtering-projects): a tag or dropdown-field item limited to teams at this site is offered only while one of them is ticked

Equipment that is not limited to any team of the site is always shown; equipment limited to teams is shown when one of them is ticked. A [company event](#company-events) limited to teams follows the same rule: it shows on the timelines and in the Staff & Calendar view's Company Events row only while one of its teams is ticked (or under **Whole site**), while a whole-site event always shows.

A project created while the filter is active starts with the filter's teams ticked, so it appears in the view you are looking at.

### Who Can Manage Teams

| Action | Admin | Superuser | User |
|--------|-------|-----------|------|
| Create, edit and delete teams | Every site | Their own sites | No |
| Assign a project to teams | Yes | Yes | Project manager of that project |
| Use the team filter | Yes | Yes | Yes |

---

## Bank Holidays

Bank holidays are configured **per site** and affect working-day calculations. They appear as highlighted columns on the Gantt and Staff timelines.

Open **Settings → Bank holidays** (Admins and Superusers; superusers only for sites they belong to). Pick a **Site** (defaults to the site you are viewing) and a **Year** (or **All years**). The table lists each holiday's date, end date, name and **Source**:

- **Nager** — fetched automatically from the public-holiday service
- **Custom** — added by hand, imported from a calendar file, or a Nager holiday that has been edited

From the toolbar you can **Refresh from Nager**, **Export .ics**, **Import .ics** and **Add holiday**. **Refresh from Nager** is not shown while the bank-holiday import is turned off in [Features & defaults](#features-defaults).

### Automatic Fetching

If a site has a **country** set, Milestone can auto-fetch public holidays from the [Nager holiday API](https://nagerholidays.com/). Creating a site with a country, or changing a site's country, fetches them straight away. An administrator can turn this import off in [Features & defaults](#features-defaults); the holidays already imported then stay and are no longer refreshed.

1. In **Settings → Sites**, edit the site and set its **Country** (and optionally **Region/State Code**), then click **Save Changes**
2. In **Settings → Bank holidays**, select the site and click **Refresh from Nager** (the **Refresh** button in the site's details form does the same) — Milestone fetches public holidays for the current and next year
3. If a region code is set, only holidays that apply nationally or to that region are included
4. Only public and bank holidays are imported — school, observance and optional days don't affect working-day calculations

The last refresh timestamp is shown in the site's details form: *"Last updated: April 2026"*.

A refresh replaces the site's Nager holidays but never touches custom ones. A custom holiday also **wins over Nager for every day it covers**: Nager entries falling on those days are not added, so an edited or imported holiday is never duplicated. A Nager entry is also skipped when a custom holiday in the same year has the **same name** (ignoring case and surrounding spaces) — that is how a holiday you moved to another date is recognised.

!!! note "Holiday names are in English"
    Imported holiday names come from the holiday API in English (for example *Swiss National
    Day* rather than *Nationalfeiertag*). To use another name, edit the holiday — it becomes a
    custom holiday and keeps your name across refreshes.

!!! note "Behind a corporate firewall?"
    Fetching holidays is an outbound call from the Milestone **server** to `nagerholidays.com`.
    If your network blocks server-to-internet traffic, ask your administrator to allow it —
    see [Network & Firewall Requirements](../admin-guide/installation.md#network-firewall-requirements).
    Everything else keeps working if it's blocked — and you can still fill the site's holidays
    by [importing an .ics file](#importing-holidays-from-a-calendar-file).

### Adding a Holiday

1. Click **Add holiday**
2. Enter the **Name** (e.g., "Company Anniversary")
3. Set the **Date** (required)
4. Optionally set an **End date** for multi-day holidays — left empty it reads *Same day*, and **Clear end date** in the calendar removes one
5. Save

Added holidays are custom holidays for the selected site.

### Editing and Deleting Holidays

Every holiday can be edited or deleted with the icons at the end of its row, whatever its source:

- **Editing a Nager holiday** turns it into a **Custom** holiday. It keeps your changes on the next refresh instead of being overwritten or duplicated. A holiday moved to another date is recognised by its name, so the original does not come back — but if you both **rename and move** it, the refresh no longer recognises it and the Nager original returns at its original date. Keep the original name when you move a holiday.
- **Deleting a Nager holiday** removes it until the next **Refresh from Nager**, which brings it back. To drop a public holiday for good, edit it instead (for example rename it) or accept that it returns on refresh. While the import is turned off, a deleted holiday does not come back.
- **Deleting a custom holiday** removes it permanently.

### Importing Holidays from a Calendar File

Use **Import .ics** to load holidays from a calendar export — useful when the server cannot reach the holiday service, or when your HR department publishes the official calendar as a file.

1. Click **Import .ics**
2. Under **Import into**, tick one or more target sites (the selected site is preselected)
3. Drop an `.ics` file onto the upload zone, or click to browse
4. Review the preview: one file can hold many entries, and **yearly recurring** entries are expanded into one row per year (from last year up to two years ahead). Entries that already exist on the site (same date and name) are flagged **Exists** and unticked; yearly rows are flagged **Yearly**
5. Untick anything you don't want and click **Import**

A summary shows how many holidays were created and skipped. Imported holidays are stored as **custom** holidays. Entries with a recurrence other than yearly, cancelled entries, and entries without a date are listed as *not imported* with the reason.

Calendar files are limited to **5 MB** (for holidays, company events and absences alike); for a larger export, export a shorter date range. Large files are imported in batches of 500 entries, so a long export is fine as long as it stays under the size limit. `.ics` imports are unavailable in [What-If mode](what-if-planning.md).

### Exporting Holidays to Calendar

Click **Export .ics** to download the holidays currently listed (selected site and year) as an `.ics` calendar file. The **Export to Outlook** button on the Bank Holidays row of the Staff & Calendar view does the same for the current site. Import the file into Outlook, Google Calendar, or any calendar app.

### Holidays in the Staff & Calendar view

Expand the **Bank Holidays** row in the Staff & Calendar view to see all holidays for the current site. Each entry is labelled **Holiday** (from the holiday service) or **Custom**. Admins and superusers can click an entry to edit it in Settings, delete it with the × button, or click **+ Add custom holiday** to open Settings → Bank holidays with the add form ready.

![Staff & Calendar view with the Bank Holidays row expanded, listing the site's holidays](../assets/screenshots/bank-holidays.png){ loading=lazy }

### How Holidays Affect the Timeline

- Holiday dates appear as **shaded columns** on the Gantt timeline
- They are **not counted as working days** in working-day calculations
- They do **not** reduce anyone's capacity in the Staff workload view — to take a site's staff out of the plan for a day, add a company event marked as a [site closure](#site-closures)
- The Staff View shows holiday labels in the timeline header

!!! note
    Only **Superusers and Admins** can add, edit, delete, import and refresh holidays — superusers only on sites they belong to. Regular users can view holidays but not modify them. Changes appear for other signed-in users straight away.

---

## Company Events

Company events are dated markers shown on the timeline (e.g., "ISO Audit", "All-Hands Meeting", "Annual Retreat"). One event can apply to **several sites**, so an audit or shutdown is entered once instead of once per site. An event can also be marked as a [site closure](#site-closures), which makes the staff of its sites unavailable for its dates.

Open **Settings → Company events** (Admins and Superusers). Filter by **Site** (or **All my sites**) and **Year**. The table shows each event's dates, name, color, **Sites** and **Teams** — the teams it is limited to, or *Whole site*; site closures carry a **Closure** badge.

### Adding and Editing an Event

1. Click **Add event**, or the edit icon on an existing event
2. Enter the **Name** (e.g., "ISO Audit")
3. Set the **Start date** (required) and optionally an **End date** for multi-day events — left empty it reads *Same day*, and **Clear end date** in the calendar removes one
4. Under **Sites**, tick every site the event applies to. Superusers can only choose sites they belong to
5. **Teams (optional)** — for each selected site that has teams, leave **Whole site** on, or switch it off and tick the [teams](#teams) the event is for. A site where no team is ticked keeps the whole site
6. Pick a **Color**
7. Tick **Site closure — staff on these sites are unavailable** if the sites are closed on those dates (see [Site Closures](#site-closures)). Once you tick teams in step 5 the switch reads **Site closure — staff of the selected teams on these sites are unavailable**, with the note that only members of the ticked teams lose their capacity and everyone else on those sites is unaffected
8. Save

Editing an event changes it on every site it is linked to.

### Deleting an Event

- In **Settings → Company events**, the delete icon removes the event from **all** of its sites (the confirmation lists them).
- Superusers can't edit or delete an event that is also **shared with sites they don't manage** (the edit and delete icons are disabled). Instead, **Remove from my sites** (the broken-link icon) unlinks it from their own sites; the other sites keep it.
- In the Staff & Calendar view, the × on a Company Events entry deletes a single-site event. For an event **shared with other sites**, it only removes the event from the current site; the other sites keep it.

### Importing and Exporting Events

**Import .ics** works like the [holiday import](#importing-holidays-from-a-calendar-file): choose the target sites under **Add the events to**, pick a default **Color** for the imported events, optionally tick **Site closure — staff on these sites are unavailable**, drop the file and review the preview. The closure tick applies to the newly created events only. An event that already exists with the same dates and name is not duplicated — it is linked to any selected sites it is missing and keeps its own closure setting. **Export .ics** downloads the events currently listed; site closures are exported as busy / *out of office* time, plain events as free time.

### How Events Appear

- Company events display as **colored bands** in the strip under the day labels of every timeline header (Gantt, Staff, Equipment, Cross-site and Archived), at every zoom — see [Holidays and events on the timeline](gantt-charts.md#holidays-and-events-on-the-timeline)
- **Several events on the same day** are stacked on up to three lanes (below a bank holiday's orange line), with **+N** for any that do not fit; at quarter and year zoom a week or month shows one band and the number of its events. Hover or click the strip to list them all, with their dates, and **Site closure**, **Closure for &lt;teams&gt;** or **Teams: &lt;teams&gt;** on the events limited to teams
- A plain event is informational only — it **does not affect working day calculations** or staff availability
- Events are visible to all users on the sites they are linked to
- In the Staff & Calendar view, admins and superusers can click an event to edit it in Settings, or click **+** on the Company Events row to add one; in the timeline strip's panel, a click on an event's name opens it the same way
- An event limited to teams follows the header [team filter](#team-filter), and the Company Events row names its teams after the event's name

### Site Closures

Tick **Site closure — staff on these sites are unavailable** (it reads *staff of the selected teams on these sites* once teams are ticked) on an event for a shutdown, a company holiday or anything else that closes a site. For every day of the event, everyone who belongs to one of the event's sites is treated as away, like an [absence that counts as unavailable](vacations.md#absence-types):

- In the [Staff workload view](staff-management.md#site-closures-in-the-workload) their cells show **0% available** in the event's color, with the tooltip *Site closed: &lt;event name&gt;*. Work assigned on those days is flagged as a **conflict**
- Today's availability in the Staff & Calendar view and on the resource cards shows them as unavailable during a closure
- Their assignment bars in the Gantt chart are marked on the closed days
- The timeline columns of the event get a stronger, hatched tint, the timeline strip's panel tags it **Site closure**, and the Staff & Calendar view's Company Events row labels the entry **Closure** instead of **Event**

A person on several sites is unavailable when **any** of their sites is closed. Plain events and bank holidays do not reduce anyone's availability — only events marked as closures do.

**A closure limited to teams takes out only their members.** The **Closure** badge in the event list says so in its hover text. At a site where the event names teams, only the members of those teams are unavailable; everyone else on that site keeps working. Such a closure never shades the calendar header as closed: its timeline columns get a plain event's tint instead of the hatched closure tint, since the rest of the site is open. In the Staff & Calendar view's Company Events row, the hover text of its **Closure** label names the teams. A plain event limited to teams is still shown to the whole site, unless the header [team filter](#team-filter) leaves its teams out.

The site export's **Company events** sheet has a **Staff unavailable** column showing which events are closures.

---

## User Management

Open **Settings → Users** to manage accounts. What you can do here follows your role's **Users** permissions: viewing accounts, creating them, editing names, job titles, capacity, sites, teams and skills, changing someone else's email or password, editing administrator accounts, changing roles, activating or deactivating, and deleting. With the default roles, administrators can do all of it; superusers can view users and edit their details, sites and skills — but not create, delete, enable or disable users, change roles, change someone else's email or password, or edit administrator accounts. Fields you cannot change are shown read-only. The list only holds people of the sites you can see. Nobody can change their own role or deactivate or delete their own account.

Deactivating, deleting or demoting a user, or resetting their password, signs them out everywhere immediately, including live updates in open tabs.

![User list with role, skill, and site columns](../assets/screenshots/manage-users.png){ loading=lazy }

### User Fields

| Field | Description |
|-------|-------------|
| **Email** | Login email address (unique) |
| **Password** | Required for new users, optional when editing (leave empty to keep it). New and changed passwords need **at least 8 characters** and at most 72 bytes; existing shorter passwords keep working until they are changed |
| **First Name** / **Last Name** | Display name |
| **Job Title** | Role description shown in staff lists. Free-text with autocomplete suggestions — see [Job Title Suggestions](#job-title-suggestions) |
| **Role** | Administrator, Superuser, User or a custom role — see [Roles & Permissions](#roles-permissions). Roles granting permissions you don't hold are disabled in the list |
| **Sites** | One or more sites the user belongs to — and, without **See all sites**, the only sites they can see. You can only pick among the sites you see yourself |
| **Skills** | Tags for resource planning (see Skills Management below) |
| **Teams** | Shown read-only in the user list; membership is edited in [Settings → Teams](#teams) |
| **Active** | Deactivate to prevent login without deleting |
| **Bookable as a resource** | Whether the person appears in the Staff view and panel and can be booked on projects — see [Bookable as a Resource](#bookable-as-a-resource). Off by default for administrators, on for everyone else |

### Bookable as a Resource

The **Bookable as a resource** switch (under **Resource** in the user form) decides who can be planned, independently of the role:

- **On** — the person is listed in the [Staff view and panel](staff-management.md#staff-list-panel) of their sites and can be booked on projects, phases, subphases and Kanban cards, by others or by themself
- **Off** — the person is not listed and cannot receive new bookings: booking them is refused with *This person is not bookable as a resource*, and their own **Assign me…** and **Join** entries are hidden. Their existing bookings stay as they are and can still be changed or removed. A pending request of theirs to be booked somewhere can no longer be approved — it closes as expired; their requests to change or remove an existing booking can still be decided

New administrator accounts start with the switch **off** (an administrator who also works on projects can simply turn it on); every other new account starts with it **on**. While you create an account the switch follows the role you pick until you change it yourself. Upgrading changes nobody: existing administrators are not bookable, everyone else is. The user list shows a **Not bookable** badge next to people with the switch off.

Changing the switch is a profile edit: it needs the same permission as editing the person's name or capacity (and **Edit administrator accounts** for an administrator). The site's [Excel export](import-export.md#site-excel-export) lists it in the **Bookable** column of the Users sheet.

### User Roles

What each role may do is set in [Settings → Roles](#roles-permissions). With the shipped defaults:

| Permission | Admin | Superuser | User |
|-----------|-------|-----------|------|
| View projects & timeline | Yes | Yes | Yes |
| Create and delete projects (at their sites) | Yes | Yes | No |
| Edit a project, its phases, subphases and Kanban cards | Yes | Yes | Project manager of that project |
| Manage staff assignments | Yes | Yes | Project manager of that project; anyone for their own time ("Assign me…"), with [approval](#approvals) where the role needs it |
| Manage equipment assignments | Yes | Yes | Project manager of that project |
| Enter What-If mode (from the Gantt chart) | Yes | Yes | No |
| Open the [Dashboards](dashboards.md) shared with them | Yes | Yes | Yes |
| Build, share and delete their own dashboards | Yes (any dashboard) | Yes | No |
| Manage bank holidays & company events (own sites) | Yes | Yes | No |
| Manage teams (own sites) | Yes | Yes | No |
| Edit users, skills, equipment, equipment types, predefined phases | Yes | Yes | No |
| Create, delete, enable/disable users; change roles | Yes | No | No |
| General settings, sites, absence types, tags, project fields, custom columns, SSO, roles | Yes | No | No |
| See every site | Yes | No (own sites) | No (own sites) |
| Book own absences ([My absences](vacations.md#my-absences)) | Yes | Yes | Yes |

### Filtering Users

The user management table supports filtering by:

- **Status**: Active / Disabled
- **Role**: any role, built-in or custom
- **Job Title**: Dynamic list from existing users
- **Site**: Filter by site assignment
- **Skills**: Filter by assigned skill

The results count updates as filters are applied (e.g., "12 users (filtered from 20)").

### Job Title Suggestions

The **Job Title** field is a free-text input backed by an autocomplete
dropdown. It does not have a separately managed list — instead, it
suggests every distinct job title already used by another user on this
instance. This keeps titles consistent across the team without an admin
needing to curate them.

How it behaves:

- **Click or focus** the field to see all existing titles, sorted
  alphabetically.
- **Start typing** to narrow suggestions to those containing what you've
  typed (case-insensitive substring match).
- **Pick a suggestion** with the mouse or **↑ / ↓ arrow keys** + **Enter**.
- **Type a brand-new value** and just save — the entry doesn't have to
  match a suggestion. Once saved, that new title becomes a suggestion
  for the next user added.
- **Press Escape** to close the dropdown without picking anything.
- The dropdown is scrollable when the list is long and stays anchored
  to the input even on small screens.

Notes:

- SSO-provisioned users (Microsoft Entra ID) receive their job title
  directly from the `jobTitle` claim returned by the identity provider —
  these are written to the user record as-is and become available as
  suggestions for the next user you create manually.
- Renaming a title on one user does not propagate to other users; you
  must edit each user individually if you want to retire an old title.
  An old title only stops appearing in suggestions once no remaining
  user has it set.

---

## Skills Management

Skills are colored tags assigned to staff members for resource planning and filtering. Open **Settings → Skills** (or **Manage Skills** in the Users section).

![Skills list — colored skills with edit and delete actions](../assets/screenshots/skills-mgmt.png){ loading=lazy }

### Creating a Skill

1. Click **Add Skill** in the Skills section
2. Fill in:
   - **Name** (required, max 100 characters, must be unique)
   - **Description** (optional)
   - **Color** — choose from 10 preset colors or use the custom color picker:
     - Presets: Blue, Purple, Green, Amber, Red, Cyan, Pink, Lime, Orange, Indigo
     - Custom: Click the color picker to choose any hex color
3. A **live preview** shows the skill name with its color dot
4. Click **Save**

### Editing a Skill

Click the **edit icon** on any skill in the list to modify its name, description, or color. Changes apply immediately to all users who have the skill assigned.

### Deleting a Skill

Click the **trash icon** on a skill. A confirmation dialog warns: *"This will remove the skill from all users who have it assigned."* Deletion cascades to remove the skill from every user.

### Assigning Skills to Users

1. Open **Settings → Users** and edit (or create) a user
2. In the **Skills** section, click skill buttons to toggle them on/off
   - Selected skills show a blue-tinted background with a color dot
   - Unselected skills show a gray border
3. To create a new skill inline, click **+ New skill**, type a name, and press Enter
4. Save the user — skills are updated immediately

### Filtering Staff by Skills

In the **Staff & Calendar** view, open the **Filter** panel:

1. Under the **Skills** section, check one or more skills
2. Each skill shows its assigned **color dot** next to the name
3. Staff members matching **any** of the selected skills are shown (OR logic)
4. The header updates to show the filtered count: "8/20 staff"
5. Click **Clear All** to reset all filters

Skills are also visible as colored badges in the **Users** table (first 3 shown, "+N" for additional).

---

## Absence Types

Absence types are the kinds of time off people can book — for example Holidays, Home Office or Illness. They are shared by **all sites** and managed by **admins** in **Settings → Absence types**. Every absence is booked with a type; see [Vacations & Time Off](vacations.md#absence-types) for how they are used.

New installations and upgraded ones start with these types:

| Type | Counts as unavailable |
|------|-----------------------|
| Holidays | Yes |
| Home Office | No |
| Illness | Yes |
| Business Trip | Yes |
| Training | Yes |

Absences that existed before absence types were introduced are filed under **Holidays**.

### Managing Types

Each type has:

- **Name** — must be unique
- **Color** — used for the absence bars and badges in the Staff & Calendar view and on the timeline
- **Counts as unavailable** — when ticked (Holidays, Illness…), the absence removes the person's capacity in the workload views. When unticked (Home Office), the absence is shown on the timeline but the person stays available for planning
- **Active** — inactive types are hidden when booking a new absence, but existing absences keep their label and color

To add a type, enter a name at the bottom of the list (e.g., "Parental leave"), choose whether it counts as unavailable, pick a color and add it. Click the edit icon to change a type's name or color, and use the toggles to change the other settings. **Drag** types to reorder them — the order is used in every absence-type picker.

### Deleting a Type

A type can only be deleted while **no absence uses it**. If it is in use, deletion is refused with *"in use — deactivate it instead"*: untick **Active** so it is no longer offered for new absences.

---

## Equipment Types

Equipment types categorize your inventory for filtering in the Equipment View. Manage them in **Settings → Equipment types**, or click **Manage Types** in the Equipment section.

### Creating Types

A type exists as long as at least one piece of equipment uses it, so types are created through equipment: when creating or editing an equipment item, click **+ New type**, enter a name, and confirm. The type is saved with the equipment item. (Settings → Equipment types has no **Add Type** button any more — a type without equipment could not be stored.)

### Renaming Types

1. Open **Settings → Equipment types**
2. Click the **edit icon** on a type
3. Enter the new name
4. Click **Rename Type**

!!! note
    Renaming a type updates **all equipment items** that use it. A warning shows how many items will be affected.

### Deleting Types

Click the delete icon on a type and confirm. A type can only be deleted once **no equipment item** uses it; if equipment still uses it, the deletion is refused with a message telling you to change those items' type in **Equipment** first.

Superusers can rename or delete a type only when **every** piece of equipment of that type is at one of their sites; otherwise the change is refused, because types are shared by the whole workspace.

### Type Filtering

In the **Equipment View**, use the type filter dropdown to show/hide equipment by type:

- Click the filter button to open the dropdown
- Use **Select All** / **Clear** for quick selection
- Check individual types to filter
- The filter button shows the active count (e.g., "3 types")

---

## Project Fields

Project fields are what a project holds besides its name, dates, manager and teams (see [Project fields in the Gantt chart](gantt-charts.md#project-fields)). Open **Settings → Project fields** (Admins — the *Manage project fields* permission); everyone who can edit a project fills them in the project dialog. The same list chooses which of them, and which other rows, the Gantt chart shows when you hold Shift over a project bar, and a [preview](#preview) beside it shows both.

![Settings → Project fields: the built-in fields with their labels and Shown switches, the Project type dropdown open on its items, the Area multi-select field and the add-field row under the list](../assets/screenshots/project-fields-settings.png){ loading=lazy }

### Built-in Fields

**Customer**, **Sales PM**, **Volume** and **Confirmed** are part of every project. The list has six aligned columns — **Field**, **Label**, **Format**, **In project dialog**, **In Gantt details** and the row's actions — and the two switch columns decide **In project dialog** and **In Gantt details** (the details shown when you hold Shift over a project bar in the Gantt chart). For each field:

- **Label** — Type another name (for example *Client* instead of *Customer*); leave the box empty to keep the default. The new name applies when you leave the box or press Enter; Escape puts back the stored name. It replaces the default everywhere the field is named, for the whole workspace: in the project dialog, the Gantt chart's Shift-hover details and the Archived view (*No Client*). The defaults shown here are the names used everywhere else too.
- **In project dialog** — Switch Customer, Sales PM or Volume off to hide it from the project dialog and the views. Hiding keeps the values stored; switching the field back on shows them again. Hiding a field also switches its **In Gantt details** off, and that switch stays off and locked while the field is hidden, with the note *Hidden fields are never shown*. Show the field again and switch **In Gantt details** on again if you want it there.
- **In Gantt details** — Whether the Shift-hover details show the field. Volume is shown in its format.
- **Format** (Volume only) — Volume is a number and has a **Format** like a [number field](#custom-fields), **1.0** (one decimal) by default, with the same choices and preview line. The project dialog shows Volume in that format and refuses a decimal beyond it; new values are rounded half up when saved, and the site export writes Volume in that format (12.0 stays 12.0 in Excel). Volumes saved before are not changed.

**Confirmed** can be renamed but not hidden: it drives the project status, the striped look of unconfirmed projects, the default project order and the sidebar counts. Its **In project dialog** column reads *Always*.

Under **Also in the Gantt details** follow the rows of the details that are not fields: **PM**, **Tags**, **Period**, **Completion**, **Work days**, **Total** and **Assigned staff**, each with its **In Gantt details** switch. PM and Tags are in every project dialog (*Always*); the others are not dialog fields (*—*).

By default the details show what they always did: Customer, PM, Confirmed, Tags, Period, Completion, Work days, Total and Assigned staff. Sales PM, Volume and custom fields are off until you switch them on. The order of the details is fixed; you choose what is shown, not where. A row with no value for a project is left out of that project's details.

Changes apply right away, for everyone — there is no Save button. *Saving…* and then *Saved* show at the top of the page while a change is written; if a change is refused, the message shows there and the page goes back to what is stored.

On a phone the column headings are hidden and each switch, and the *Always* / — of the dialog column, is captioned *Dialog* or *Gantt*.

### Custom Fields

In the add row under the **Custom fields** list, type the new field's name, pick its type and click **Add field**:

| Type | In the project dialog |
|------|-----------------------|
| **Dropdown** | One item of a list |
| **Multi-select dropdown** | Any number of items of a list |
| **Text** | Free text, up to 2,000 characters |
| **Number** | A number, kept to the field's **Format** |
| **Switch** | On or off |

- **Order** — Drag fields to change the order of the project dialog, the [Filter](gantt-charts.md#filtering-projects) and the **Group by** / **Colour by** lists.
- **Edit** — Click the pencil to rename the field (and, on a number field, change its **Format**), then **Save**; **Cancel** or Escape discards the edit. A field's type cannot be changed after it is created.
- **Format** — A number field's **Format** is picked in the add row while **Number** is chosen, or in its edit form. It is shown as the pattern of the number 1: **As typed** keeps every decimal entered, **1**, **1.0**, **1.00** and **1.000** keep none to three. A line under the picker previews the choice: "Values are saved as typed.", or for **1.0** "12.345 is saved and shown as 12.3." — in the edit form followed by "Existing values are not changed, only shown rounded." New values are rounded half up when saved (2.5 → 3, 0.125 → 0.13 at **1.00**), and the project dialog shows the field in that format: it does not let you type more decimals than the format keeps (12.34 cannot be entered at **1.0**) and completes the missing ones when you leave the box (12 → 12.0). Its figures are drawn in a medium weight with the digits aligned, at the size of the other fields, so the decimal separator stands out. Values saved before are not changed; they are shown — and exported — rounded. The site export writes the values in the field's format, so Excel shows 12.0 at **1.0** rather than 12. In the **Custom fields** list the field's **Format** column shows it (**1.0**, or **As typed**), under Volume's, and the type pill reads just **Number**.
- **Delete** — Click the bin; the confirmation says how many projects hold a value, and every value of the field is removed.

No field is required, and custom fields cannot be hidden — they are always in the project dialog (*Always*); delete one you no longer need. Each custom field has an **In Gantt details** switch, off for a new field: switched on, the Shift-hover details show the field after the assigned staff, in the order of the list. A dropdown field shows its items as coloured pills there, a switch *Yes* or *No*, a number in the field's format.

### Dropdown Items

Click the list icon (**Items**) of a dropdown or multi-select dropdown field (a new one opens there directly) to edit its items:

- **Add** — Type the item's name, pick a colour and click **Add item**. A new item is available at all sites.
- **Name, colour and sites** — Click the pencil on an item. By default an item applies to **all sites**; switch that off to pick the sites where it is offered. For each site that has [teams](#teams), leave **Whole site** on, or switch it off and tick teams: at that site the item is then offered only on projects of those teams. Restricting an item is refused while a project at a removed site, or outside the ticked teams, still holds it; the message says how many.
- **Order** — Drag items to reorder them within the field. The order decides which item a project is grouped under and coloured by when it holds several.
- **Delete** — Removes the item from every project; you are asked to confirm.

The item colours are the dots in the project dialog's multi-select dropdowns, the Filter dots, the section headers of **Group by** and the bar colours of **Colour by**.

### Preview

A **Preview** card beside the list (under it on a narrow window) shows a sample project with every field filled. Its two buttons switch between:

- **Gantt details** (the default) — the Shift-hover details, built the way the Gantt chart builds them, with the rows switched on.
- **Project dialog** — the dialog's fields with their labels, only the ones shown in the dialog.

The preview follows every switch at once and a label while you type it. It uses sample values — *Sample project*, *Example Ltd*, today's date and the next 90 days, the first two tags — and its controls are dimmed: it is a picture of the result, not a form. What you switch here is what everyone sees, right away.

!!! note "Former tag groups"
    Version 2.0.0 turned tag groups into project fields. On upgrade, each tag group became a dropdown field — a single-select group a **Dropdown**, any other group a **Multi-select dropdown** — with its tags as the items, keeping their colours, order and site and team limits; projects keep what they had selected. Tags that were in no group stay tags.

---

## Tags

Tags are coloured labels attached to projects (see [Tags in the Gantt chart](gantt-charts.md#tags)). Admins manage them in **Settings → Tags**; everyone who can edit a project attaches them from the project dialog. Categories with fixed choices, such as a project type, belong in a dropdown [project field](#project-fields).

![Settings → Tags: the tag list with colours and the sites each tag applies to, and the Add tag row](../assets/screenshots/settings-tags.png){ loading=lazy }

- **Name and colour** — Edit the name inline; pick a colour from the swatches or enter a custom one.
- **Sites** — By default a tag applies to **all sites**. Switch that off to pick the sites where the tag is offered. Restricting a tag is refused while projects at a site you are removing still use it. Deleting a site also deletes tags that were limited to that site only.
- **Teams** — For each site where the tag applies and that has [teams](#teams), leave **Whole site** on, or switch it off and tick teams: at that site the tag is then offered only on projects of those teams. Limiting a tag is refused while a project outside the ticked teams still uses it. The tag list shows *limited to N teams* next to the sites.
- **Order** — Drag tags to reorder them; the order is the one of the picker, the Filter and **Colour by → Tags**.
- **Delete** — Removes the tag from every project; you are asked to confirm.

---

## Predefined Phases

Phase templates that appear as options when creating a new project — pre-selected, unless an administrator turned that off in [Features & defaults](#features-defaults).

![Predefined phases — drag handles, active toggles, and the Add Phase form](../assets/screenshots/predefined-phases.png){ loading=lazy }

### Managing Templates

1. Open **Settings → Predefined phases** (Admins and Superusers)
2. Each template has:
   - **Name** — The phase name (e.g., "Planning", "Execution", "Review")
   - **Color** — Color used for the phase bar on the timeline
   - **Active/Inactive** — Only active templates appear in the project creation modal
   - **Display Order** — Drag to reorder how templates are listed

### How Templates Work

When creating a new project, all **active** predefined phases are pre-selected as checkboxes. Uncheck any you don't need for that project. The selected phases are created with default durations matching the project's start and end dates.

### Adding a Template

1. Click **+ Add Phase**
2. Enter the name and pick a color
3. The new template is active by default and appears at the end of the list
4. Drag to reorder as needed

---

## Custom Columns

Add custom data fields to the project panel in the Gantt chart. See [Gantt Charts — Custom Columns](gantt-charts.md#custom-columns) for full details on creating, editing, and using custom columns.
