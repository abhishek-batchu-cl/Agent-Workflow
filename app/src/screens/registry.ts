export interface NavItem {
  id: string
  label: string
  /** Sidebar chapter. The chapters follow the SOW modules A to D. */
  group: string
}

const START = 'Start here'
const A = '1. Where inventory stands'
const B = '2. What will be needed'
const C = '3. What to order and when'
const D = '4. What it is worth'
const REF = 'Proof and reference'

export const NAV: NavItem[] = [
  { id: 'summary', label: 'Executive summary', group: START },
  { id: 'overview', label: 'Inventory at a glance', group: A },
  { id: 'visibility', label: 'Stock by warehouse', group: A },
  { id: 'stock-status', label: 'Stock health', group: A },
  { id: 'idle', label: 'Slow, non-moving and obsolete', group: A },
  { id: 'mtd-ytd', label: 'Consumption, month and year', group: A },
  { id: 'alerts', label: 'Alerts', group: A },
  { id: 'forecast', label: 'Demand forecast', group: B },
  { id: 'requirements', label: 'Requirements, 3 / 6 / 12 months', group: B },
  { id: 'inventory-forecast', label: 'Inventory forecast', group: B },
  { id: 'mrp', label: 'MRP run', group: C },
  { id: 'pr', label: 'Purchase advice', group: C },
  { id: 'criticality', label: 'Criticality', group: C },
  { id: 'planning', label: 'Planning parameters', group: C },
  { id: 'notifications', label: 'Notifications', group: C },
  { id: 'value', label: 'Savings and opportunity', group: D },
  { id: 'budget', label: 'Budget vs actual', group: D },
  { id: 'kpis', label: 'KPIs', group: D },
  { id: 'milestones', label: 'Milestones', group: REF },
  { id: 'variable-pay', label: 'Incentive example', group: REF },
  { id: 'reports', label: 'Reports', group: REF },
]

/** Plant-level pages that are not filtered by the global filter bar. */
export const NO_FILTER = new Set(['summary', 'inventory-forecast'])

export const navLabel = (id: string): string => NAV.find((n) => n.id === id)?.label ?? id
