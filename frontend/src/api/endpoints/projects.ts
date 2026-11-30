/**
 * Projects API endpoints
 */

import { apiGet, apiPost, apiPut, apiDelete, isWhatIfActive } from '../client';
import { useAppStore } from '@/stores/appStore';
import type { 
  Project, 
  CreateProjectRequest, 
  UpdateProjectRequest,
  Phase,
  CreatePhaseRequest,
  UpdatePhaseRequest,
  Subphase,
  CreateSubphaseRequest,
  UpdateSubphaseRequest,
  StaffAssignment,
  AssignmentApproval,
  PendingBookingResponse,
  CreateStaffAssignmentRequest,
  UpdateStaffAssignmentRequest,
  EquipmentAssignment,
  CreateEquipmentAssignmentRequest,
  CardStatus,
  ProjectFieldValue,
} from '@/types';

// =============================================================================
// PROJECTS
// =============================================================================

/**
 * Get all projects
 * @param archived - Filter: 'all', 'true', 'false' (default: active only)
 */
export async function getProjects(archived: 'all' | 'true' | 'false' = 'false'): Promise<Project[]> {
  // The endpoint is paginated (default 50, max 200 per page); read every page
  // so sites with many projects -- archived ones count -- are not truncated.
  const PAGE_SIZE = 200;
  const all: Project[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const response = await apiGet<{ items: Project[]; total: number; offset: number; limit: number }>(
      `/api/projects?archived=${archived}&limit=${PAGE_SIZE}&offset=${offset}`
    );
    all.push(...response.items);
    if (response.items.length < PAGE_SIZE || all.length >= response.total) {
      return all;
    }
  }
}

/**
 * Get a single project with all nested data
 */
export async function getProject(id: number): Promise<Project> {
  return apiGet<Project>(`/api/projects/${id}`);
}

/**
 * Create a new project
 */
export async function createProject(data: CreateProjectRequest): Promise<Project> {
  return apiPost<Project>('/api/projects', data);
}

/**
 * Update a project
 */
export async function updateProject(id: number, data: UpdateProjectRequest): Promise<Project> {
  return apiPut<Project>(`/api/projects/${id}`, data);
}

/**
 * Delete a project
 */
export async function deleteProject(id: number): Promise<void> {
  await apiDelete(`/api/projects/${id}`);
}

/**
 * Archive a project
 */
export async function archiveProject(id: number): Promise<Project> {
  return apiPut<Project>(`/api/projects/${id}`, { archived: true });
}

/**
 * Restore an archived project
 */
export async function restoreProject(id: number): Promise<Project> {
  return apiPut<Project>(`/api/projects/${id}`, { archived: false });
}

// =============================================================================
// PHASES
// =============================================================================

/**
 * Create a new phase for a project
 * Backend expects: { type, start_date, end_date, is_milestone }
 */
export async function createPhase(projectId: number, data: CreatePhaseRequest): Promise<Phase> {
  // Map frontend 'name' to backend 'type'
  const backendData: Record<string, unknown> = {
    type: data.name,
    start_date: data.start_date,
    end_date: data.end_date,
    is_milestone: data.is_milestone ?? false,
  };
  
  // Include optional fields if provided
  if (data.order_index !== undefined) {
    backendData.order_index = data.order_index;
  }
  if (data.dependencies !== undefined) {
    backendData.dependencies = data.dependencies;
  }
  
  return apiPost<Phase>(`/api/projects/${projectId}/phases`, backendData);
}

/**
 * Update a phase
 * Backend expects 'type' instead of 'name' for the phase name
 */
export async function updatePhase(phaseId: number, data: UpdatePhaseRequest): Promise<Phase> {
  // Map frontend 'name' to backend 'type'
  const backendData: Record<string, unknown> = {};
  
  if (data.name !== undefined) {
    backendData.type = data.name;
  }
  if (data.start_date !== undefined) {
    backendData.start_date = data.start_date;
  }
  if (data.end_date !== undefined) {
    backendData.end_date = data.end_date;
  }
  if (data.is_milestone !== undefined) {
    backendData.is_milestone = data.is_milestone;
  }
  if (data.dependencies !== undefined) {
    backendData.dependencies = data.dependencies;
  }
  if (data.completion !== undefined) {
    backendData.completion = data.completion;
  }
  if (data.weekday_move !== undefined) {
    backendData.weekday_move = data.weekday_move;
  }
  
  return apiPut<Phase>(`/api/phases/${phaseId}`, backendData);
}

/**
 * Delete a phase
 */
export async function deletePhase(phaseId: number): Promise<void> {
  await apiDelete(`/api/phases/${phaseId}`);
}

// =============================================================================
// SUBPHASES
// =============================================================================

/**
 * Create a new subphase under a phase
 * Backend endpoint: POST /phases/{phase_id}/subphases
 */
export async function createSubphase(
  phaseId: number, 
  projectId: number, 
  data: CreateSubphaseRequest
): Promise<Subphase> {
  const backendData: Record<string, unknown> = {
    name: data.name,
    start_date: data.start_date,
    end_date: data.end_date,
    project_id: projectId,
    is_milestone: data.is_milestone ?? false,
  };
  
  // Include optional fields if provided
  if (data.order_index !== undefined) {
    backendData.order_index = data.order_index;
  }
  if (data.dependencies !== undefined) {
    backendData.dependencies = data.dependencies;
  }
  
  return apiPost<Subphase>(`/api/phases/${phaseId}/subphases`, backendData);
}

/**
 * Create a nested subphase under another subphase
 * Backend endpoint: POST /subphases/{subphase_id}/children
 */
export async function createChildSubphase(
  parentSubphaseId: number,
  projectId: number,
  data: CreateSubphaseRequest
): Promise<Subphase> {
  const backendData: Record<string, unknown> = {
    name: data.name,
    start_date: data.start_date,
    end_date: data.end_date,
    project_id: projectId,
    is_milestone: data.is_milestone ?? false,
  };
  
  // Include optional fields if provided
  if (data.order_index !== undefined) {
    backendData.order_index = data.order_index;
  }
  if (data.dependencies !== undefined) {
    backendData.dependencies = data.dependencies;
  }
  
  return apiPost<Subphase>(`/api/subphases/${parentSubphaseId}/children`, backendData);
}

/**
 * Update a subphase
 */
export async function updateSubphase(subphaseId: number, data: UpdateSubphaseRequest): Promise<Subphase> {
  return apiPut<Subphase>(`/api/subphases/${subphaseId}`, data);
}

/**
 * Delete a subphase
 */
export async function deleteSubphase(subphaseId: number): Promise<void> {
  await apiDelete(`/api/subphases/${subphaseId}`);
}

// =============================================================================
// STAFF ASSIGNMENTS
// =============================================================================

/**
 * What a staff-assignment write answers: the row (direct write), or the 202
 * body when the caller's own booking needs approval (`isPendingResponse` in
 * ./approvals tells them apart).
 */
export type StaffAssignmentWrite = StaffAssignment | PendingBookingResponse;

/**
 * What a removal answers: `{success}` (removed; `cancelled` when it withdrew
 * one's own pending create), or the 202 body (removal sent for approval).
 */
export type StaffAssignmentRemoval =
  | { success?: boolean; cancelled?: boolean }
  | PendingBookingResponse;

/**
 * Create a staff assignment
 * Can be assigned to project, phase, or subphase
 */
export async function createStaffAssignment(
  data: CreateStaffAssignmentRequest & { 
    project_id?: number; 
    phase_id?: number; 
    subphase_id?: number; 
  }
): Promise<StaffAssignmentWrite> {
  // Determine endpoint based on what we're assigning to
  if (data.subphase_id) {
    return apiPost<StaffAssignmentWrite>(`/api/subphases/${data.subphase_id}/staff`, data);
  } else if (data.phase_id) {
    return apiPost<StaffAssignmentWrite>(`/api/phases/${data.phase_id}/staff`, data);
  } else if (data.project_id) {
    return apiPost<StaffAssignmentWrite>(`/api/projects/${data.project_id}/staff`, data);
  }
  throw new Error('Must specify project_id, phase_id, or subphase_id');
}

/**
 * Update a staff assignment
 * Routes to correct endpoint based on assignment level. On a phase /
 * subphase, `{start_date, end_date}` unlink the booking (dates within the
 * card) and `{start_date: null, end_date: null}` relink it.
 */
export async function updateStaffAssignment(
  assignmentId: number, 
  data: UpdateStaffAssignmentRequest,
  level: 'project' | 'phase' | 'subphase' = 'project'
): Promise<StaffAssignmentWrite> {
  const endpoint = level === 'subphase' 
    ? `/api/subphase-staff/${assignmentId}`
    : level === 'phase'
    ? `/api/phase-staff/${assignmentId}`
    : `/api/assignments/${assignmentId}`;
  return apiPut<StaffAssignmentWrite>(endpoint, data);
}

/**
 * Delete a staff assignment
 * Routes to correct endpoint based on assignment level
 */
export async function deleteStaffAssignment(
  assignmentId: number,
  level: 'project' | 'phase' | 'subphase' = 'project'
): Promise<StaffAssignmentRemoval> {
  const endpoint = level === 'subphase' 
    ? `/api/subphase-staff/${assignmentId}`
    : level === 'phase'
    ? `/api/phase-staff/${assignmentId}`
    : `/api/assignments/${assignmentId}`;
  return apiDelete<StaffAssignmentRemoval>(endpoint);
}

// =============================================================================
// EQUIPMENT ASSIGNMENTS
// =============================================================================

/**
 * Create an equipment assignment
 * Can be assigned to project, phase, or subphase
 */
export async function createEquipmentAssignment(
  data: CreateEquipmentAssignmentRequest & { project_id: number }
): Promise<EquipmentAssignment> {
  // Equipment bookings are project-level: booked from a phase or subphase row
  // too, they go to the project (the server has no phase / subphase route).
  const { project_id, equipment_id, start_date, end_date, note } = data;
  const body = { equipment_id, start_date, end_date, ...(note !== undefined ? { note } : {}) };
  return apiPost<EquipmentAssignment>(`/api/projects/${project_id}/equipment`, body);
}

/**
 * Update an equipment assignment
 */
export async function updateEquipmentAssignment(
  assignmentId: number, 
  data: Partial<CreateEquipmentAssignmentRequest>
): Promise<EquipmentAssignment> {
  return apiPut<EquipmentAssignment>(`/api/equipment-assignments/${assignmentId}`, data);
}

/**
 * Delete an equipment assignment
 */
export async function deleteEquipmentAssignment(assignmentId: number): Promise<void> {
  await apiDelete(`/api/equipment-assignments/${assignmentId}`);
}

// =============================================================================
// BULK OPERATIONS
// =============================================================================

/**
 * Transform API response from snake_case to camelCase
 */
/**
 * `field_values` as the API sends it (a JSON object keyed by the field id as a
 * string) → numeric keys. Non-numeric keys are dropped; a missing or
 * malformed object becomes `{}`.
 */
export function transformFieldValues(raw: unknown): Record<number, ProjectFieldValue> {
  const values: Record<number, ProjectFieldValue> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return values;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const id = Number(key);
    if (Number.isInteger(id) && id > 0) values[id] = value as ProjectFieldValue;
  }
  return values;
}

function transformProject(project: Record<string, unknown>): Project {
  const phases = (project.phases ?? []) as Record<string, unknown>[];
  const staffAssignments = (project.staff_assignments ?? project.staffAssignments ?? []) as Record<string, unknown>[];
  const equipmentAssignments = (project.equipment_assignments ?? project.equipmentAssignments ?? []) as Record<string, unknown>[];
  return {
    ...(project as unknown as Project),
    // Ensure arrays exist and transform nested data
    phases: phases.map(transformPhase),
    staffAssignments: staffAssignments.map((a) => transformStaffAssignment(a)),
    equipmentAssignments: equipmentAssignments.map(transformEquipmentAssignment),
    field_values: transformFieldValues(project.field_values),
  };
}

// Phase color - use theme-aware function
import { getPhaseColor, getDepthColor } from '@/utils/themeColors';

// Legacy constants for fallback (kept for reference)
const PHASE_COLOR_FALLBACK = '#ec4899';

// Subphase depth colors fallback
const DEPTH_COLORS_FALLBACK: Record<number, string> = {
  1: '#06b6d4',  // Cyan
  2: '#8b5cf6',  // Purple
  3: '#3b82f6',  // Blue
  4: '#f97316',  // Orange
  5: '#10b981',  // Green
  6: '#ec4899',  // Pink
  7: '#eab308',  // Yellow
  8: '#14b8a6',  // Teal
  9: '#a855f7',  // Light Purple
};

function getDepthColorWithFallback(depth: number): string {
  // Try to get from CSS variables first, fall back to hardcoded
  try {
    return getDepthColor(depth);
  } catch {
    return DEPTH_COLORS_FALLBACK[depth] || DEPTH_COLORS_FALLBACK[1];
  }
}

function getPhaseColorWithFallback(): string {
  try {
    return getPhaseColor();
  } catch {
    return PHASE_COLOR_FALLBACK;
  }
}

function transformPhase(phase: Record<string, unknown>): Phase {
  const children = (phase.children ?? phase.subphases ?? []) as Record<string, unknown>[];
  const staffAssignments = (phase.staff_assignments ?? phase.staffAssignments ?? []) as Record<string, unknown>[];
  const equipmentAssignments = (phase.equipment_assignments ?? phase.equipmentAssignments ?? []) as Record<string, unknown>[];
  return {
    id: phase.id as number,
    project_id: phase.project_id as number,
    name: (phase.type || phase.name || 'Phase') as string,  // API returns 'type' for phases
    start_date: phase.start_date as string,
    end_date: phase.end_date as string,
    color: getPhaseColorWithFallback(),
    order_index: (phase.sort_order ?? 0) as number,
    completion: (phase.completion ?? null) as number | null,
    // Must default: a tenant mid auto-migration serves rows without `status`.
    status: (phase.status ?? 'todo') as CardStatus,
    // Handle SQLite integer (0/1) and boolean
    is_milestone: Boolean(phase.is_milestone),
    dependencies: (phase.dependencies ?? []) as Phase['dependencies'],
    children: children.map((s: Record<string, unknown>) => transformSubphase(s, 1)),
    staffAssignments: staffAssignments.map((a) => transformStaffAssignment(a, phase)),
    equipmentAssignments: equipmentAssignments.map(transformEquipmentAssignment),
  };
}

function transformSubphase(subphase: Record<string, unknown>, depth: number = 1): Subphase {
  const actualDepth = (subphase.depth ?? depth) as number;
  const children = (subphase.children ?? []) as Record<string, unknown>[];
  const staffAssignments = (subphase.staff_assignments ?? subphase.staffAssignments ?? []) as Record<string, unknown>[];
  const equipmentAssignments = (subphase.equipment_assignments ?? subphase.equipmentAssignments ?? []) as Record<string, unknown>[];
  return {
    id: subphase.id as number,
    project_id: subphase.project_id as number,
    parent_phase_id: subphase.parent_type === 'phase' ? subphase.parent_id as number : null,
    parent_subphase_id: subphase.parent_type === 'subphase' ? subphase.parent_id as number : null,
    name: subphase.name as string,
    start_date: subphase.start_date as string,
    end_date: subphase.end_date as string,
    color: getDepthColorWithFallback(actualDepth),
    order_index: (subphase.sort_order ?? 0) as number,
    completion: (subphase.completion ?? null) as number | null,
    // Must default: a tenant mid auto-migration serves rows without `status`.
    status: (subphase.status ?? 'todo') as CardStatus,
    // Handle SQLite integer (0/1) and boolean
    is_milestone: Boolean(subphase.is_milestone),
    dependencies: (subphase.dependencies ?? []) as Subphase['dependencies'],
    children: children.map((s: Record<string, unknown>) => transformSubphase(s, actualDepth + 1)),
    staffAssignments: staffAssignments.map((a) => transformStaffAssignment(a, subphase)),
    equipmentAssignments: equipmentAssignments.map(transformEquipmentAssignment),
  };
}

/**
 * `card` = the phase / subphase the row is booked on (absent at project
 * level). Card rows carry their effective dates and `linked` from the server;
 * a server before 1.17.0 sent neither, so such a row reads as linked with the
 * card's dates.
 */
function transformStaffAssignment(
  assignment: Record<string, unknown>,
  card?: Record<string, unknown>
): StaffAssignment {
  return {
    id: assignment.id as number,
    staff_id: assignment.staff_id as number,
    staff_name: assignment.staff_name as string | undefined,
    project_id: assignment.project_id as number | null | undefined,
    phase_id: assignment.phase_id as number | null | undefined,
    subphase_id: assignment.subphase_id as number | null | undefined,
    allocation: (assignment.allocation ?? assignment.allocation_percent ?? 100) as number,
    start_date: (assignment.start_date ?? card?.start_date) as string,
    end_date: (assignment.end_date ?? card?.end_date) as string,
    linked: card ? assignment.linked == null || Boolean(assignment.linked) : false,
    approval_status: assignment.approval_status === 'pending' ? 'pending' : 'approved',
    approval: transformApproval(assignment.approval),
  };
}

/** The open request on a row; null when nothing awaits a decision. */
function transformApproval(raw: unknown): AssignmentApproval | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  return {
    request_id: a.request_id as number,
    action: a.action as string,
    requester_id: a.requester_id as number,
    requested: (a.requested ?? null) as AssignmentApproval['requested'],
    previous: (a.previous ?? null) as AssignmentApproval['previous'],
    created_at: (a.created_at ?? null) as string | null,
    can_decide: Boolean(a.can_decide),
  };
}

function transformEquipmentAssignment(assignment: Record<string, unknown>): EquipmentAssignment {
  return {
    id: assignment.id as number,
    equipment_id: assignment.equipment_id as number,
    equipment_name: assignment.equipment_name as string | undefined,
    project_id: assignment.project_id as number | null | undefined,
    phase_id: assignment.phase_id as number | null | undefined,
    subphase_id: assignment.subphase_id as number | null | undefined,
    start_date: assignment.start_date as string,
    end_date: assignment.end_date as string,
    note: (assignment.note as string | null | undefined) ?? null,
  };
}

/**
 * Load all projects with full nested data for display.
 *
 * What-If guard: while What-If mode is active the local project tree IS the
 * sandbox, and every write is queued instead of sent, so a server reload would
 * throw the user's What-If edits off the screen (they would stay queued but
 * invisible). Every "reload after a write" call site in the app goes through
 * this function, so the guard lives here: in What-If mode it returns the
 * current local projects unchanged and logs a warning. Objects created during
 * What-If therefore do not appear until Apply (their server ids are unknown
 * until then — a documented What-If limitation).
 *
 * Code that genuinely needs server state during What-If (whatIfStore after a
 * failed Apply) uses fetchAllProjects() instead.
 */
export async function loadAllProjects(): Promise<Project[]> {
  if (isWhatIfActive()) {
    console.warn('[What If] Skipping project reload from the server while What-If mode is active');
    return useAppStore.getState().projects;
  }
  return fetchAllProjects();
}

/**
 * Every project with its full nested data, page by page from
 * `GET /api/projects/details` (2.5.1): one request per 200 projects, each item
 * exactly the `GET /api/projects/{id}` body. Before 2.5.1 the app sent the list
 * and then one request per project, all at once -- with many browsers open
 * that exhausted the server's connection pool.
 */
export async function getProjectDetails(archived: 'all' | 'true' | 'false' = 'false'): Promise<Project[]> {
  const PAGE_SIZE = 200;
  const all: Project[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const response = await apiGet<{ items: Project[]; total: number; offset: number; limit: number }>(
      `/api/projects/details?archived=${archived}&limit=${PAGE_SIZE}&offset=${offset}`
    );
    all.push(...response.items);
    if (response.items.length < PAGE_SIZE || all.length >= response.total) {
      return all;
    }
  }
}

/**
 * Fetch all projects with full nested data from the server, unconditionally
 * (ignores What-If mode — see loadAllProjects).
 */
export async function fetchAllProjects(): Promise<Project[]> {
  const fullProjects = await getProjectDetails('all');
  // Transform to ensure correct property names
  return fullProjects.map(p => transformProject(p as unknown as Record<string, unknown>));
}
