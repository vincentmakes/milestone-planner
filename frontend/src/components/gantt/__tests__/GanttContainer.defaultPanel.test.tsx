/**
 * GanttContainer opens the admin's default overview panel (Settings →
 * Features & defaults) each time it mounts, for those who may see that panel
 * -- whoever may open the view of the same name (`views.staff`,
 * `views.equipment`), manager of a project or not; the user may close it, and
 * a later settings refetch does not reopen it.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { GanttContainer } from '../GanttContainer';
import { useAppStore } from '@/stores/appStore';
import { useViewStore } from '@/stores/viewStore';
import { makeUser } from '@/test/factories';
import { USER_DEFAULTS } from '@/test/permissionFixtures';
import type { InstanceSettings, Project, Site } from '@/types';

vi.mock('../ProjectPanel', async () => {
  const { forwardRef } = await import('react');
  return { ProjectPanel: forwardRef(() => null) };
});
vi.mock('../Timeline', async () => {
  const { forwardRef } = await import('react');
  return { Timeline: forwardRef(() => null) };
});
vi.mock('@/hooks', () => ({
  useScrollSync: () => {},
  useFilteredProjects: (projects: Project[]) => projects,
}));
vi.mock('@/components/views/StaffView/StaffView', () => ({ StaffView: () => <div>Staff & Calendar panel</div> }));
vi.mock('@/components/views/EquipmentView/EquipmentView', () => ({
  EquipmentView: () => <div>Equipment overview</div>,
}));

const projects = [{ id: 1, name: 'Alpha', site_id: 1, confirmed: true, pm_id: 7, tags: [] }] as unknown as Project[];

function seed(panel: string | null, user = makeUser({ id: 9, role: 'admin' })) {
  const settings: InstanceSettings | null = panel === null ? null : { gantt_default_panel: panel };
  useAppStore.setState({
    projects,
    tags: [],
    teams: [],
    currentSite: { id: 1, name: 'Basel' } as Site,
    currentUser: user,
    instanceSettings: settings,
  });
}

beforeEach(() => {
  localStorage.clear();
  useViewStore.setState({
    ganttGrouping: {},
    collapsedGanttSections: {},
    teamFilters: {},
    showStaffOverview: false,
    showEquipmentOverview: false,
  });
});

describe('GanttContainer default overview panel', () => {
  it('leaves its root at the app scale: the compact scale sits on the data areas inside', () => {
    seed('none');
    const { container } = render(<GanttContainer />);
    expect(container.firstElementChild).not.toHaveClass('compact-ui');
  });

  it('opens the Staff panel when the default is staff', () => {
    seed('staff');
    render(<GanttContainer />);
    expect(screen.getByText('Staff & Calendar panel')).toBeInTheDocument();
    expect(useViewStore.getState().showStaffOverview).toBe(true);
  });

  it('opens the Equipment panel, closing the Staff one, when the default is equipment', () => {
    useViewStore.setState({ showStaffOverview: true });
    seed('equipment');
    render(<GanttContainer />);
    expect(screen.getByText('Equipment overview')).toBeInTheDocument();
    expect(screen.queryByText('Staff & Calendar panel')).not.toBeInTheDocument();
    expect(useViewStore.getState()).toMatchObject({ showEquipmentOverview: true, showStaffOverview: false });
  });

  it('keeps the browser\'s own choice when the default is none', () => {
    useViewStore.setState({ showStaffOverview: true });
    seed('none');
    render(<GanttContainer />);
    expect(useViewStore.getState()).toMatchObject({ showStaffOverview: true, showEquipmentOverview: false });
  });

  it('opens it for a plain user who manages no project (project 1 is someone else\'s)', () => {
    // The regression: the panels were limited to people managing a project,
    // so most users never saw the Equipment panel in the Gantt.
    seed('equipment', makeUser({ id: 9, role: 'user' }));
    render(<GanttContainer />);
    expect(useViewStore.getState().showEquipmentOverview).toBe(true);
    expect(screen.getByText('Equipment overview')).toBeInTheDocument();
  });

  it('opens the Staff panel for a plain user too', () => {
    seed('staff', makeUser({ id: 9, role: 'user' }));
    render(<GanttContainer />);
    expect(screen.getByText('Staff & Calendar panel')).toBeInTheDocument();
  });

  it('opens nothing for a role without the view of that panel', () => {
    const noEquipment = USER_DEFAULTS.filter((key) => key !== 'views.equipment');
    // Managing the project (id 7 is its PM) is no longer what counts
    seed('equipment', makeUser({ id: 7, role: 'user', permissions: noEquipment }));
    render(<GanttContainer />);
    expect(useViewStore.getState().showEquipmentOverview).toBe(false);
    expect(screen.queryByText('Equipment overview')).not.toBeInTheDocument();
  });

  it('renders no panel for a flag left on in the browser by a role that lost the view', () => {
    useViewStore.setState({ showStaffOverview: true });
    seed('none', makeUser({ id: 9, role: 'user', permissions: USER_DEFAULTS.filter((key) => key !== 'views.staff') }));
    render(<GanttContainer />);
    expect(screen.queryByText('Staff & Calendar panel')).not.toBeInTheDocument();
  });

  it('applies the default once the user is there, when the settings loaded first', () => {
    seed('staff', null as never);
    render(<GanttContainer />);
    expect(useViewStore.getState().showStaffOverview).toBe(false);

    act(() => useAppStore.setState({ currentUser: makeUser({ id: 9, role: 'user' }) }));
    expect(useViewStore.getState().showStaffOverview).toBe(true);
    expect(screen.getByText('Staff & Calendar panel')).toBeInTheDocument();
  });

  it('waits for the settings to load, then applies the default once', () => {
    seed(null);
    render(<GanttContainer />);
    expect(useViewStore.getState().showStaffOverview).toBe(false);

    act(() => useAppStore.getState().setInstanceSettings({ gantt_default_panel: 'staff' }));
    expect(useViewStore.getState().showStaffOverview).toBe(true);
  });

  it('lets the user close it: a settings refetch does not reopen it, the next opening does', () => {
    seed('staff');
    const { unmount } = render(<GanttContainer />);
    act(() => useViewStore.getState().setShowStaffOverview(false));

    act(() => useAppStore.getState().setInstanceSettings({ gantt_default_panel: 'staff', show_weekends: 'true' }));
    act(() => useAppStore.getState().setInstanceSettings({ gantt_default_panel: 'equipment' }));
    expect(useViewStore.getState()).toMatchObject({ showStaffOverview: false, showEquipmentOverview: false });

    unmount();
    render(<GanttContainer />);
    expect(useViewStore.getState().showEquipmentOverview).toBe(true);
  });
});
