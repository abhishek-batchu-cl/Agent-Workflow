// Plain-language labels for the codes in the published data. Display only: CSV exports keep the raw codes.

const LABELS: Record<string, string> = {
  // movement class
  ACTIVE: 'Active',
  SM: 'Slow-moving',
  NM: 'Non-moving',
  SLOW_MOVING: 'Slow-moving',
  NON_MOVING: 'Non-moving',
  OBSOLETE: 'Obsolete',
  NO_MOVEMENT: 'No movement',
  nm: 'Non-moving',
  // stock status
  CRITICAL_SHORTAGE: 'Critical shortage',
  UNDERSTOCK: 'Understock',
  OVERSTOCK: 'Overstock',
  DOH_OVER_180: 'Over 180 days of stock',
  NORMAL: 'Healthy',
  HEALTHY: 'Healthy',
  NO_STOCK: 'No stock',
  DEMAND_FALLING: 'Demand falling',
  EXCESS: 'Excess stock',
  // alerts
  PREDICTED_SM: 'Predicted slow-moving',
  PREDICTED_DEMAND_FALLING: 'Demand falling',
  PR_TIMING_OVERDUE: 'Order due now',
  OVERDUE_PO: 'Purchase order overdue',
  MAINTENANCE_PLAN_INCOMPLETE: 'Maintenance plan incomplete',
  // forecast methods
  model: 'AI model',
  naive: 'Last value carried forward',
  snaive7: 'Same day last week',
  snaive365: 'Same day last year',
  avg_rate: 'Historical average',
  croston_sba: 'Intermittent-demand method',
  base_plus_pm: 'Base rate plus planned maintenance',
  zero_plus_planned: 'Planned maintenance only',
  None: '--',
}

/** Known code -> label. Other single-word codes (VITAL, PUMP_COMPONENTS, steady) become sentence case; ids and short codes (ZSPR) are left alone. */
export function label(v: unknown): string {
  if (v === null || v === undefined) return '--'
  const s = String(v)
  if (s in LABELS) return LABELS[s]
  const oneCase = s === s.toUpperCase() || s === s.toLowerCase()
  if (/^[A-Za-z_]+$/.test(s) && oneCase && (s.includes('_') || s.length > 4)) {
    const t = s.replace(/_/g, ' ').toLowerCase()
    return t.charAt(0).toUpperCase() + t.slice(1)
  }
  return s
}
