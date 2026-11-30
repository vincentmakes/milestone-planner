import { useState, useEffect, useMemo, useRef } from 'react';
import { useDismissableOverlay } from '@/hooks/useDismissableOverlay';
import { useAppStore } from '@/stores/appStore';
import { useViewStore } from '@/stores/viewStore';
import { useWhatIfStore } from '@/stores/whatIfStore';
import { SiteSelector } from './SiteSelector';
import { TeamSelector } from './TeamSelector';
import { DateNavigation } from './DateNavigation';
import { UserMenu } from './UserMenu';
import { ThemeToggle } from './ThemeToggle';
import { WhatIfToggle } from './WhatIfToggle';
import { InstanceTitle } from './InstanceTitle';
import { UndoRedoControls } from './UndoRedoControls';
import { ViewModeControls } from './ViewModeControls';
import { ZoomControls } from './ZoomControls';
import { HeaderOverflowMenu, OverflowRow } from './HeaderOverflowMenu';
import { OnlineUsers } from '@/components/common/OnlineUsers';
import { SyncStatus } from './SyncStatus';
import { NotificationBell } from '@/components/common/NotificationBell';
import { useHeaderDensity, type HeaderDensity } from '@/hooks/useHeaderDensity';
import { getTheme, isDarkTheme, type Theme } from '@/utils/storage';
import { getSetting } from '@/api/endpoints/settings';
import { canBookEquipmentOnAny, canBookSelf, canManageAnyProject } from '@/utils/permissions';
import { useOverviewPanels } from '@/hooks/useOverviewPanels';
import { useHasPermission } from '@/hooks/useCan';
import styles from './Header.module.css';
import { Icon, BriefcaseIcon, UsersIcon, PanelsIcon } from '@/components/common/Icon';

/**
 * Which controls leave the bar for the overflow menu, per density tier.
 *
 * This table is the whole responsive contract: every control renders in
 * exactly one place at any width, and nothing is ever simply dropped. Adding a
 * control to the bar means giving it a row here — see useHeaderDensity for the
 * width budget behind the tiers.
 */
type HeaderControl = 'zoom' | 'undoRedo' | 'viewModes' | 'theme' | 'whatIf';

/** Avatars before the "+N" chip takes over. */
const AVATARS_SHOWN: Record<HeaderDensity, number> = {
  full: 3,
  compact: 3,
  condensed: 2,
  minimal: 1,
};

const IN_OVERFLOW_MENU: Record<HeaderDensity, ReadonlySet<HeaderControl>> = {
  full: new Set(),
  compact: new Set(),
  // Zoom and undo/redo go first: both already have keyboard equivalents in
  // useKeyboardShortcuts (`+`/`-`, Ctrl+Z / Ctrl+Y). View modes have none.
  condensed: new Set(['zoom', 'undoRedo']),
  minimal: new Set(['zoom', 'undoRedo', 'viewModes', 'theme', 'whatIf']),
};

export function Header() {
  const currentUser = useAppStore((s) => s.currentUser);
  const projects = useAppStore((s) => s.projects);
  const whatIfMode = useWhatIfStore((s) => s.whatIfMode);
  const currentView = useViewStore((s) => s.currentView);
  const toggleShowStaffOverview = useViewStore((s) => s.toggleShowStaffOverview);
  const toggleShowEquipmentOverview = useViewStore((s) => s.toggleShowEquipmentOverview);
  
  const [theme, setThemeState] = useState<Theme>(() => getTheme());
  const [customLogoDark, setCustomLogoDark] = useState<string>('');
  const [customLogoLight, setCustomLogoLight] = useState<string>('');
  const [showPanelsDropdown, setShowPanelsDropdown] = useState(false);
  const panelsDropdownRef = useRef<HTMLDivElement>(null);
  const panelsTriggerRef = useRef<HTMLButtonElement>(null);
  const { onBlur: onPanelsBlur } = useDismissableOverlay({
    open: showPanelsDropdown,
    onClose: () => setShowPanelsDropdown(false),
    wrapperRef: panelsDropdownRef,
    triggerRef: panelsTriggerRef,
  });

  // Load custom logos
  useEffect(() => {
    const loadCustomLogos = async () => {
      try {
        const [darkResult, lightResult] = await Promise.all([
          getSetting('header_logo_dark').catch(() => ({ value: null })),
          getSetting('header_logo_light').catch(() => ({ value: null })),
        ]);
        if (darkResult.value) setCustomLogoDark(darkResult.value);
        if (lightResult.value) setCustomLogoLight(lightResult.value);
      } catch (err) {
        // Use default logos on error
      }
    };
    loadCustomLogos();
  }, []);

  // Watch for theme changes
  useEffect(() => {
    const observer = new MutationObserver(() => {
      const currentTheme = document.documentElement.dataset.theme as Theme;
      if (currentTheme && currentTheme !== theme) {
        setThemeState(currentTheme);
      }
    });

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    return () => observer.disconnect();
  }, [theme]);

  const canUseWhatIf = useHasPermission('whatif.use');
  // The overview panels are the Staff & Calendar / Equipment views, docked:
  // whoever may open the view may dock it (same rule as GanttContainer).
  const { canStaff, canEquipment, showStaffPanel, showEquipmentPanel } = useOverviewPanels();
  const canShowPanels = canStaff || canEquipment;
  // Dragging a resource onto a project is a booking right, not a view right:
  // the hint only promises it to those who may drag something at all -- the
  // rules of useResourceDragDrop: people onto a project they manage,
  // themselves when their role books its own time, equipment when they may
  // book it on at least one project.
  const canAssignResources =
    canManageAnyProject(currentUser, projects) ||
    canBookEquipmentOnAny(currentUser, projects) ||
    canBookSelf(currentUser, currentUser?.id);
  const isGanttView = currentView === 'gantt';
  // What-If is a Gantt-only sandbox: the toggle is offered only there. An active
  // sandbox stays reachable anywhere (defensive — switching views is blocked
  // while it runs) so Apply/Discard can never disappear.
  const showWhatIf = canUseWhatIf && (isGanttView || whatIfMode);
  // Every view except Kanban renders a timeline, so date navigation, the view-mode
  // switcher and zoom belong to all of them but the board. Undo/redo act on the
  // Gantt's edits only, so they are offered on the Gantt alone (like What-If).
  const isTimelineView = currentView !== 'kanban';

  const density = useHeaderDensity();
  const inMenu = IN_OVERFLOW_MENU[density];

  // Determine logo source
  const logoSrc = useMemo(() => {
    const custom = isDarkTheme(theme) ? customLogoDark : customLogoLight;
    // A tenant's own logo is never substituted — only our own wordmark is
    // traded for the mark when the bar is tight.
    if (custom) return custom;
    if (density === 'minimal') return '/img/milestone_logo_no_text.svg';
    return isDarkTheme(theme)
      ? '/img/milestone_logo_dark_theme.svg'
      : '/img/milestone_logo_light_theme.svg';
  }, [theme, customLogoDark, customLogoLight, density]);

  // Count active panels
  const activePanelCount = (showStaffPanel ? 1 : 0) + (showEquipmentPanel ? 1 : 0);

  const menuRows = [
    isTimelineView && inMenu.has('viewModes') && (
      <OverflowRow key="view" label="View">
        <ViewModeControls />
      </OverflowRow>
    ),
    isTimelineView && inMenu.has('zoom') && (
      <OverflowRow key="zoom" label="Zoom">
        <ZoomControls />
      </OverflowRow>
    ),
    isGanttView && inMenu.has('undoRedo') && (
      <OverflowRow key="history" label="History">
        <UndoRedoControls />
      </OverflowRow>
    ),
    inMenu.has('theme') && (
      <OverflowRow key="theme" label="Theme">
        <ThemeToggle />
      </OverflowRow>
    ),
    // Not while active — the active state stays in the bar instead.
    showWhatIf && inMenu.has('whatIf') && !whatIfMode && (
      <OverflowRow key="whatif" label="What If">
        <WhatIfToggle />
      </OverflowRow>
    ),
  ].filter(Boolean);

  return (
    <header
      className={`${styles.header} ${whatIfMode ? styles.whatIfActive : ''}`}
      // Every responsive rule in Header.module.css keys off this, so the
      // breakpoints stay in useHeaderDensity and out of the stylesheet.
      data-density={density}
    >
      {/* LEFT: Branding & Context */}
      <div className={styles.left}>
        <div className={styles.logo}>
          <img src={logoSrc} alt="Milestone" className={styles.logoImg} />
        </div>
        {/* Branding is the first thing to go: it costs ~150px and tells a
            returning user nothing they do not already know. */}
        {(density === 'full' || density === 'compact') && <InstanceTitle />}
        <div className={styles.divider} />
        <SiteSelector />
        <TeamSelector />
      </div>

      {/* CENTER: Timeline Controls */}
      <div className={styles.center}>
        {isTimelineView && (
          <>
            <DateNavigation shortLabel={density !== 'full'} />

            <div className={styles.divider} />

            {!inMenu.has('viewModes') && (
              <>
                <ViewModeControls />
                <div className={styles.divider} />
              </>
            )}

            {isGanttView && !inMenu.has('undoRedo') && (
              <>
                <UndoRedoControls />
                <div className={styles.divider} />
              </>
            )}

            {!inMenu.has('zoom') && <ZoomControls />}
          </>
        )}
      </div>

      {/* RIGHT: Actions & User */}
      <div className={styles.right}>
        {/* Panels Toggle (Staff/Equipment) - in the Gantt view, for whoever may
            open the Staff & Calendar or the Equipment view */}
        {canShowPanels && isGanttView && (
          <div ref={panelsDropdownRef} className={styles.panelsWrapper} onBlur={onPanelsBlur}>
            <button
              ref={panelsTriggerRef}
              type="button"
              className={`${styles.panelsBtn} ${activePanelCount > 0 ? styles.hasActive : ''}`}
              onClick={() => setShowPanelsDropdown(!showPanelsDropdown)}
              title="Toggle overview panels"
              aria-expanded={showPanelsDropdown}
              aria-haspopup="dialog"
            >
              <Icon icon={PanelsIcon} size={16} />
              <span>Panels</span>
              {activePanelCount > 0 && (
                <span className={styles.panelsBadge}>{activePanelCount}</span>
              )}
            </button>
            
            {showPanelsDropdown && (
              <div className={styles.panelsDropdown} role="dialog" aria-label="Overview panels">
                <div className={styles.panelsDropdownHeader}>Overview Panels</div>
                <div className={styles.panelButtons}>
                  {canStaff && (
                    <button
                      className={`${styles.panelToggleBtn} ${showStaffPanel ? styles.active : ''}`}
                      onClick={() => {
                        toggleShowStaffOverview();
                        setShowPanelsDropdown(false);
                      }}
                    >
                      <Icon icon={UsersIcon} size={18} />
                      <span>Staff & Calendar</span>
                    </button>
                  )}
                  {canEquipment && (
                    <button
                      className={`${styles.panelToggleBtn} ${styles.equipment} ${showEquipmentPanel ? styles.active : ''}`}
                      onClick={() => {
                        toggleShowEquipmentOverview();
                        setShowPanelsDropdown(false);
                      }}
                    >
                      <Icon icon={BriefcaseIcon} size={18} />
                      <span>Equipment</span>
                    </button>
                  )}
                </div>
                <div className={styles.panelsHint}>
                  {canAssignResources ? 'Click to toggle • Drag staff/equipment to assign' : 'Click to toggle'}
                </div>
              </div>
            )}
          </div>
        )}
        
        {/* What-If Toggle. Stays in the bar while active whatever the density:
            a pending sandbox with unapplied edits must never hide behind a menu. */}
        {showWhatIf && (!inMenu.has('whatIf') || whatIfMode) && <WhatIfToggle />}

        <div className={styles.divider} />

        {!inMenu.has('theme') && <ThemeToggle />}

        {/* Whatever no longer fits, reachable rather than dropped. The rows are
            collected first so the Kanban board — which has no timeline controls
            to demote — never shows an empty menu. */}
        {menuRows.length > 0 && <HeaderOverflowMenu>{menuRows}</HeaderOverflowMenu>}

        {/* Live-sync status (only rendered while offline) */}
        <SyncStatus />

        {/* Notifications */}
        <NotificationBell />

        {/* Online Users */}
        <OnlineUsers maxVisible={AVATARS_SHOWN[density]} />

        {/* User Menu */}
        <UserMenu />
      </div>
    </header>
  );
}
