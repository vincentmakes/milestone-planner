/**
 * The header's responsive contract.
 *
 * Header widths are budgeted (see hooks/useHeaderDensity.ts). These tests hold
 * the two properties that budget is supposed to guarantee: every control
 * renders exactly once at any width, and no control ever becomes unreachable —
 * it moves into the overflow menu instead of disappearing.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { Header } from '../Header';
import { useAppStore } from '@/stores/appStore';
import { useViewStore } from '@/stores/viewStore';
import type { HeaderDensity } from '@/hooks/useHeaderDensity';
import { makeProject, makeTeam, makeUser } from '@/test/factories';
import { USER_DEFAULTS } from '@/test/permissionFixtures';
import type { Site } from '@/types';

// Network and presence are not what is under test here.
vi.mock('@/api/endpoints/settings', () => ({
  getSetting: vi.fn().mockResolvedValue({ value: null }),
}));
vi.mock('@/components/common/NotificationBell', () => ({
  NotificationBell: () => <div data-testid="bell" />,
}));
vi.mock('@/contexts/WebSocketContext', () => ({
  useWebSocketContext: () => ({ offline: false, recentChanges: [] }),
}));
vi.mock('@/components/common/OnlineUsers', () => ({
  OnlineUsers: ({ maxVisible }: { maxVisible?: number }) => (
    <div data-testid="online-users" data-max-visible={maxVisible} />
  ),
}));

let density: HeaderDensity = 'full';
vi.mock('@/hooks/useHeaderDensity', () => ({
  useHeaderDensity: () => density,
}));

const TIERS: HeaderDensity[] = ['full', 'compact', 'condensed', 'minimal'];

/** Controls that must be reachable in every tier, however they are reached. */
const ALWAYS_REACHABLE = ['Zoom in', 'Zoom out', 'Undo', 'Redo'];

function renderAt(tier: HeaderDensity) {
  density = tier;
  return render(<Header />);
}

const overflowTrigger = () => screen.queryByRole('button', { name: 'More controls' });

beforeEach(() => {
  useAppStore.setState({ currentUser: makeUser({ id: 1, role: 'admin' }) });
  useViewStore.setState({ currentView: 'gantt' });
});

afterEach(() => {
  density = 'full';
});

describe('Header density', () => {
  it.each(TIERS)('exposes the tier to CSS at %s', (tier) => {
    const { container } = renderAt(tier);
    expect(container.querySelector('header')).toHaveAttribute('data-density', tier);
  });

  it.each(TIERS)('renders each control exactly once at %s', (tier) => {
    renderAt(tier);
    // Open the menu once: with it open, every control is in the DOM at the
    // same time, which is exactly when a duplicate would show up. A CSS-only
    // approach — rendering both copies and hiding one — fails here.
    if (overflowTrigger()) fireEvent.click(overflowTrigger()!);
    for (const name of ALWAYS_REACHABLE) {
      expect(screen.getAllByRole('button', { name })).toHaveLength(1);
    }
  });

  it.each(TIERS)('leaves no control unreachable at %s', (tier) => {
    renderAt(tier);
    for (const name of ALWAYS_REACHABLE) {
      if (!screen.queryByRole('button', { name })) {
        expect(overflowTrigger()).toBeInTheDocument();
        fireEvent.click(overflowTrigger()!);
      }
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it.each(TIERS)('keeps the team filter in the bar at %s when the site has teams', (tier) => {
    useAppStore.setState({ currentSite: { id: 1, name: 'Basel' } as Site, teams: [makeTeam({ site_id: 1 })] });
    try {
      renderAt(tier);
      expect(screen.getByRole('button', { name: 'Team filter: Whole site' })).toBeInTheDocument();
    } finally {
      useAppStore.setState({ currentSite: null, teams: [] });
    }
  });

  it('keeps the bar intact and shows no overflow menu at full width', () => {
    renderAt('full');
    expect(overflowTrigger()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeInTheDocument();
  });

  it('moves zoom and history out of the bar at condensed', () => {
    renderAt('condensed');
    expect(screen.queryByRole('button', { name: 'Zoom in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    // View modes have no keyboard shortcut, so they stay a tier longer.
    expect(screen.getByRole('button', { name: /week view/i })).toBeInTheDocument();
  });

  it('moves the view switcher out only at minimal', () => {
    renderAt('minimal');
    expect(screen.queryByRole('button', { name: /week view/i })).not.toBeInTheDocument();
    fireEvent.click(overflowTrigger()!);
    expect(screen.getByRole('button', { name: /week view/i })).toBeInTheDocument();
  });

  it('stays open while the zoom buttons inside it are used', () => {
    // The reason this is not the shared ContextMenu, which closes on every
    // item click: zooming is press-plus-three-times.
    renderAt('minimal');
    fireEvent.click(overflowTrigger()!);
    const panel = screen.getByRole('group', { name: 'More controls' });
    const zoomIn = within(panel).getByRole('button', { name: 'Zoom in' });

    fireEvent.click(zoomIn);
    fireEvent.click(zoomIn);

    expect(screen.getByRole('group', { name: 'More controls' })).toBeInTheDocument();
    expect(useViewStore.getState().cellWidth).toBeGreaterThan(36);
  });

  it('closes the overflow menu on Escape and on an outside click', () => {
    renderAt('minimal');
    fireEvent.click(overflowTrigger()!);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'More controls' })).not.toBeInTheDocument();

    fireEvent.click(overflowTrigger()!);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('group', { name: 'More controls' })).not.toBeInTheDocument();
  });

  it('closes the overflow menu when focus leaves it, and refocuses the trigger after Escape', () => {
    renderAt('minimal');
    fireEvent.click(overflowTrigger()!);
    const panel = screen.getByRole('group', { name: 'More controls' });
    fireEvent.blur(panel.parentElement as HTMLElement, { relatedTarget: document.body });
    expect(screen.queryByRole('group', { name: 'More controls' })).not.toBeInTheDocument();

    fireEvent.click(overflowTrigger()!);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(overflowTrigger()).toHaveFocus();
  });

  it('opens the Panels dropdown as a dialog that Escape closes, focus back on the trigger', () => {
    renderAt('full');
    const trigger = screen.getByRole('button', { name: /Panels/ });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);
    const panels = screen.getByRole('dialog', { name: 'Overview panels' });
    // The two toggles are named after the views they dock below the Gantt.
    expect(within(panels).getByRole('button', { name: 'Staff & Calendar' })).toBeInTheDocument();
    expect(within(panels).getByRole('button', { name: 'Equipment' })).toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Overview panels' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  describe('Panels button: who may dock a panel', () => {
    const openPanels = () => {
      fireEvent.click(screen.getByRole('button', { name: /Panels/ }));
      return screen.getByRole('dialog', { name: 'Overview panels' });
    };
    const without = (...keys: string[]) => USER_DEFAULTS.filter((key) => !keys.includes(key));

    it('offers both panels to a plain user who manages no project', () => {
      // The regression: the button was only shown to people managing a project
      useAppStore.setState({
        currentUser: makeUser({ id: 9, role: 'user' }),
        projects: [makeProject({ id: 1, pm_id: 7 })],
      });
      renderAt('full');
      const panels = openPanels();
      expect(within(panels).getByRole('button', { name: 'Staff & Calendar' })).toBeInTheDocument();
      expect(within(panels).getByRole('button', { name: 'Equipment' })).toBeInTheDocument();
      // The default user role books its own time (assignments.self_create):
      // it may drag itself from the Staff panel, so the hint promises dragging
      expect(within(panels).getByText('Click to toggle • Drag staff/equipment to assign')).toBeInTheDocument();
    });

    it('tells those who may book that resources can be dragged', () => {
      useAppStore.setState({ currentUser: makeUser({ id: 1, role: 'superuser' }), projects: [] });
      renderAt('full');
      expect(within(openPanels()).getByText('Click to toggle • Drag staff/equipment to assign')).toBeInTheDocument();
    });

    it('promises dragging to an equipment booker who manages no project and cannot book themself', () => {
      useAppStore.setState({
        currentUser: makeUser({
          id: 9,
          role: 'booker',
          permissions: ['views.equipment', 'equipment_bookings.manage'],
        }),
        projects: [makeProject({ id: 1, pm_id: 7 })],
      });
      renderAt('full');
      expect(within(openPanels()).getByText('Click to toggle • Drag staff/equipment to assign')).toBeInTheDocument();
    });

    it('promises no dragging to someone who may drag nothing', () => {
      // Sees the panels, manages no project, may not book equipment nor themself
      useAppStore.setState({
        currentUser: makeUser({ id: 9, role: 'user', permissions: without('assignments.self_create') }),
        projects: [makeProject({ id: 1, pm_id: 7 })],
      });
      const { unmount } = renderAt('full');
      expect(within(openPanels()).getByText('Click to toggle')).toBeInTheDocument();
      unmount();

      // Not bookable (no resource), even with the self-booking key
      useAppStore.setState({ currentUser: makeUser({ id: 9, role: 'user', is_resource: false }) });
      renderAt('full');
      expect(within(openPanels()).getByText('Click to toggle')).toBeInTheDocument();
    });

    it('offers only the panel whose view the role may open', () => {
      useAppStore.setState({ currentUser: makeUser({ role: 'user', permissions: without('views.equipment') }) });
      const { unmount } = renderAt('full');
      let panels = openPanels();
      expect(within(panels).getByRole('button', { name: 'Staff & Calendar' })).toBeInTheDocument();
      expect(within(panels).queryByRole('button', { name: 'Equipment' })).not.toBeInTheDocument();
      unmount();

      useAppStore.setState({ currentUser: makeUser({ role: 'user', permissions: without('views.staff') }) });
      renderAt('full');
      panels = openPanels();
      expect(within(panels).queryByRole('button', { name: 'Staff & Calendar' })).not.toBeInTheDocument();
      expect(within(panels).getByRole('button', { name: 'Equipment' })).toBeInTheDocument();
    });

    it('hides the button from a role with neither view, whatever it may edit', () => {
      useAppStore.setState({
        currentUser: makeUser({
          role: 'user',
          permissions: [...without('views.staff', 'views.equipment'), 'projects.edit_any'],
        }),
      });
      renderAt('full');
      expect(screen.queryByRole('button', { name: /Panels/ })).not.toBeInTheDocument();
    });

    it('toggles a panel and counts only the one that is showing', () => {
      useAppStore.setState({ currentUser: makeUser({ id: 9, role: 'user' }) });
      useViewStore.setState({ showStaffOverview: false, showEquipmentOverview: false });
      renderAt('full');
      fireEvent.click(within(openPanels()).getByRole('button', { name: 'Equipment' }));
      expect(useViewStore.getState().showEquipmentOverview).toBe(true);
      expect(screen.queryByRole('dialog', { name: 'Overview panels' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Panels/ })).toHaveTextContent('1');

      fireEvent.click(within(openPanels()).getByRole('button', { name: 'Staff & Calendar' }));
      expect(useViewStore.getState()).toMatchObject({ showStaffOverview: true, showEquipmentOverview: false });
    });
  });

  it('shows fewer avatars as the bar tightens', () => {
    const seen = TIERS.map((tier) => {
      const { unmount } = renderAt(tier);
      const value = screen.getByTestId('online-users').getAttribute('data-max-visible');
      unmount();
      return Number(value);
    });
    expect(seen).toEqual([3, 3, 2, 1]);
  });

  it('drops the wordmark only at minimal, and never a tenant logo', () => {
    const { unmount } = renderAt('condensed');
    expect(screen.getByAltText('Milestone')).toHaveAttribute(
      'src',
      expect.stringContaining('milestone_logo')
    );
    expect(screen.getByAltText('Milestone').getAttribute('src')).not.toContain('no_text');
    unmount();

    renderAt('minimal');
    expect(screen.getByAltText('Milestone').getAttribute('src')).toContain('no_text');
  });

  // Undo/redo act on the Gantt's edits: no other view offers them (the
  // dashboard builder has its own, in its edit toolbar).
  it.each(TIERS.flatMap((tier) => (['dashboards', 'staff', 'archived'] as const).map((view) => [tier, view] as const)))(
    'offers no undo or redo at %s on the %s view, in the bar or the menu',
    (tier, view) => {
      useViewStore.setState({ currentView: view });
      renderAt(tier);
      if (overflowTrigger()) fireEvent.click(overflowTrigger()!);
      expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Redo' })).not.toBeInTheDocument();
      // The rest of the timeline controls stay
      expect(screen.getByRole('button', { name: 'Zoom in' })).toBeInTheDocument();
    }
  );

  it('shows no overflow menu on the Kanban board, which has no timeline controls', () => {
    // condensed demotes only zoom and history; the board has neither, so the
    // menu would otherwise render empty.
    useViewStore.setState({ currentView: 'kanban' });
    renderAt('condensed');
    expect(overflowTrigger()).not.toBeInTheDocument();
  });
});
