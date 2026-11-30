/**
 * The Staff & Calendar / Equipment overview panels docked under the Gantt:
 * who may open them and which one is showing. The one definition, read by
 * the Header's Panels button, GanttContainer (which renders the panel and
 * applies the admin's default panel) and Timeline (scroll sync).
 *
 * A panel is the view of the same name, docked: whoever may open the view
 * (`views.staff`, `views.equipment` -- both allowed for users and superusers
 * by default) may dock it. Before 2.7.0 the panels were limited to people
 * managing at least one project, which hid them from most users; that rule
 * (`canManageAnyProject`) now only decides who may *drag* a resource onto a
 * project, inside the panels. The data needs nothing more: every user is sent
 * the staff and the bookings, and the equipment lists need `views.equipment`
 * on the server too.
 *
 * Primitive selectors only (Zustand 5): the object is assembled per render.
 */

import { useViewStore } from '@/stores/viewStore';
import { useHasPermission } from './useCan';

export interface OverviewPanels {
  /** May dock the Staff & Calendar panel (`views.staff`) */
  canStaff: boolean;
  /** May dock the Equipment panel (`views.equipment`) */
  canEquipment: boolean;
  /** The Staff & Calendar panel is open and allowed */
  showStaffPanel: boolean;
  /** The Equipment panel is open and allowed */
  showEquipmentPanel: boolean;
  /** One of the two panels is showing */
  showAny: boolean;
}

export function useOverviewPanels(): OverviewPanels {
  const canStaff = useHasPermission('views.staff');
  const canEquipment = useHasPermission('views.equipment');
  // The flags are persisted per browser: one left on by a role that has since
  // lost the view shows nothing.
  const showStaffPanel = useViewStore((s) => s.showStaffOverview) && canStaff;
  const showEquipmentPanel = useViewStore((s) => s.showEquipmentOverview) && canEquipment;
  return { canStaff, canEquipment, showStaffPanel, showEquipmentPanel, showAny: showStaffPanel || showEquipmentPanel };
}
