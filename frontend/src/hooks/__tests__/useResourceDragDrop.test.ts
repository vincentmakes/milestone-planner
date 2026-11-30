/**
 * useResourceDragDrop is the drag *source* only. The drop (assignment create,
 * What-If gate, per-target permission) lives in ResourceDropOverlay; an
 * ungated create path here once sat exported but unused (N-6) and would have
 * bypassed those checks for any future caller.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useResourceDragDrop } from '../useResourceDragDrop';
import { useAppStore } from '@/stores/appStore';
import { useUIStore } from '@/stores/uiStore';
import { makeProject, makeUser } from '@/test/factories';
import { USER_DEFAULTS } from '@/test/permissionFixtures';

describe('useResourceDragDrop', () => {
  it('exposes no drop / create path', () => {
    const { result } = renderHook(() => useResourceDragDrop());
    expect(result.current).not.toHaveProperty('handleDrop');
    expect(result.current).not.toHaveProperty('DEFAULT_DURATION_DAYS');
    expect(typeof result.current.handleDragStart).toBe('function');
    expect(typeof result.current.handleDragEnd).toBe('function');
  });
});

describe('useResourceDragDrop self-drag', () => {
  const dragEvent = () =>
    ({ preventDefault: vi.fn(), dataTransfer: { setData: vi.fn(), effectAllowed: '' } }) as unknown as React.DragEvent;

  beforeEach(() => {
    useAppStore.setState({ projects: [] });
    useUIStore.getState().endResourceDrag();
  });

  it('lets a user book themself when the role allows or needs approval', () => {
    useAppStore.setState({
      currentUser: makeUser({
        id: 4,
        role: 'user',
        permissions: USER_DEFAULTS.filter((k) => k !== 'assignments.self_create'),
        approval_required: ['assignments.self_create'],
      }),
    });
    const { result } = renderHook(() => useResourceDragDrop());
    const e = dragEvent();
    result.current.handleDragStart(e, 'staff', 4, 'Bob Brown');
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(useUIStore.getState().resourceDrag.active).toBe(true);
  });

  it('refuses the drag when the role holds no assignments.self_create', () => {
    useAppStore.setState({
      currentUser: makeUser({
        id: 4,
        role: 'user',
        permissions: USER_DEFAULTS.filter((k) => k !== 'assignments.self_create'),
      }),
    });
    const { result } = renderHook(() => useResourceDragDrop());
    const e = dragEvent();
    result.current.handleDragStart(e, 'staff', 4, 'Bob Brown');
    expect(e.preventDefault).toHaveBeenCalled();
    expect(useUIStore.getState().resourceDrag.active).toBe(false);
  });
});

describe('useResourceDragDrop equipment drag', () => {
  const dragEvent = () =>
    ({ preventDefault: vi.fn(), dataTransfer: { setData: vi.fn(), effectAllowed: '' } }) as unknown as React.DragEvent;

  beforeEach(() => {
    useAppStore.setState({ projects: [makeProject({ id: 1, pm_id: 99 })] });
    useUIStore.getState().endResourceDrag();
  });

  function dragEquipmentAs(permissions: string[]) {
    useAppStore.setState({ currentUser: makeUser({ id: 4, role: 'booker', permissions: permissions as never }) });
    const { result } = renderHook(() => useResourceDragDrop());
    const e = dragEvent();
    result.current.handleDragStart(e, 'equipment', 7, 'Reactor');
    return e;
  }

  it('lets a user who may book equipment but manages no project drag equipment', () => {
    const e = dragEquipmentAs(['views.equipment', 'equipment_bookings.manage']);
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(useUIStore.getState().resourceDrag).toMatchObject({ active: true, type: 'equipment', resourceId: 7 });
  });

  it('refuses the equipment drag without equipment_bookings.manage or a managed project', () => {
    const e = dragEquipmentAs(['views.equipment']);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(useUIStore.getState().resourceDrag.active).toBe(false);
  });

  it('lets a project manager drag equipment (the key is in the manager bundle)', () => {
    useAppStore.setState({ projects: [makeProject({ id: 1, pm_id: 4 })] });
    const e = dragEquipmentAs(['views.equipment', 'projects.manage_as_pm']);
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it('does not let equipment booking rights drag a person', () => {
    useAppStore.setState({ currentUser: makeUser({ id: 4, role: 'booker', permissions: ['equipment_bookings.manage'] as never }) });
    const { result } = renderHook(() => useResourceDragDrop());
    const e = dragEvent();
    result.current.handleDragStart(e, 'staff', 5, 'Someone else');
    expect(e.preventDefault).toHaveBeenCalled();
  });
});
