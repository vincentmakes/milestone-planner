/**
 * useOverviewPanels: the Staff & Calendar / Equipment panels docked under the
 * Gantt follow the view permissions (`views.staff`, `views.equipment`), not
 * "manages at least one project" -- the rule that hid them from most users
 * before 2.7.0.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useOverviewPanels } from '../useOverviewPanels';
import { resetAllStores, useAppStore, useViewStore } from '@/stores';
import { makeProject, makeUser } from '@/test/factories';
import { USER_DEFAULTS } from '@/test/permissionFixtures';

const without = (...keys: string[]) => USER_DEFAULTS.filter((key) => !keys.includes(key));

beforeEach(() => {
  resetAllStores();
  useViewStore.setState({ showStaffOverview: false, showEquipmentOverview: false });
});

describe('useOverviewPanels', () => {
  it('lets a plain user who manages no project dock both panels', () => {
    // Project 1 is managed by somebody else: the old rule showed nothing here
    useAppStore.setState({
      currentUser: makeUser({ id: 9, role: 'user' }),
      projects: [makeProject({ id: 1, pm_id: 7 })],
    });
    const { result } = renderHook(() => useOverviewPanels());
    expect(result.current).toEqual({
      canStaff: true,
      canEquipment: true,
      showStaffPanel: false,
      showEquipmentPanel: false,
      showAny: false,
    });

    act(() => useViewStore.getState().setShowEquipmentOverview(true));
    expect(result.current).toMatchObject({ showEquipmentPanel: true, showStaffPanel: false, showAny: true });

    act(() => useViewStore.getState().setShowStaffOverview(true));
    expect(result.current).toMatchObject({ showStaffPanel: true, showEquipmentPanel: false, showAny: true });
  });

  it('follows each view permission on its own', () => {
    useAppStore.setState({ currentUser: makeUser({ role: 'user', permissions: without('views.equipment') }) });
    expect(renderHook(() => useOverviewPanels()).result.current).toMatchObject({ canStaff: true, canEquipment: false });

    useAppStore.setState({ currentUser: makeUser({ role: 'user', permissions: without('views.staff') }) });
    expect(renderHook(() => useOverviewPanels()).result.current).toMatchObject({ canStaff: false, canEquipment: true });
  });

  it('shows nothing for a flag left on by a role that lost the view', () => {
    useViewStore.setState({ showEquipmentOverview: true });
    // Editing every project is no view right
    useAppStore.setState({
      currentUser: makeUser({ role: 'user', permissions: [...without('views.equipment'), 'projects.edit_any'] }),
    });
    const { result } = renderHook(() => useOverviewPanels());
    expect(result.current).toMatchObject({ canEquipment: false, showEquipmentPanel: false, showAny: false });

    // The role gets the view back (change:role refetches the user)
    act(() => useAppStore.setState({ currentUser: makeUser({ role: 'user' }) }));
    expect(result.current).toMatchObject({ canEquipment: true, showEquipmentPanel: true, showAny: true });
  });

  it('allows nothing without a signed-in user', () => {
    useViewStore.setState({ showStaffOverview: true });
    useAppStore.setState({ currentUser: null });
    expect(renderHook(() => useOverviewPanels()).result.current).toEqual({
      canStaff: false,
      canEquipment: false,
      showStaffPanel: false,
      showEquipmentPanel: false,
      showAny: false,
    });
  });
});
