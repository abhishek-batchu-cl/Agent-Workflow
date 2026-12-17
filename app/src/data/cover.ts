import type { MrpInput, Receipt } from './mrp'

export interface Cover {
  /** First day current stock cannot meet demand, if nothing arrives. Null when it lasts through 2026. */
  runsOut: string | null
  /** Earliest open order, late or not. */
  next: Receipt | null
  /** The earliest open order is past its promised date. */
  overdue: boolean
}

/** How long stock lasts, and what is on its way. useLastYear replaces a forecast that is far too low. */
export function cover(input: MrpInput, useLastYear: boolean): Cover {
  const perDay = (input.lastYear ?? 0) / 365
  let stock = input.available
  const runsOut = input.demand.find((d) => (stock -= useLastYear ? perDay : d.qty) < 0)?.ds ?? null
  const next = [...input.receipts].sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
  return { runsOut, next, overdue: next !== null && next.date < input.asOf }
}

/** What a planner should do about a spare that is below its safety stock. */
export function shortageAction(c: Cover): string {
  if (!c.next) return 'Raise a PR'
  if (c.overdue) return 'Chase the overdue order'
  if (c.runsOut && c.runsOut < c.next.date) return 'Expedite: runs out before delivery'
  return 'Delivery arrives in time'
}

export type Priority = 'High' | 'Medium' | 'Low'
const CRITICALITY = ['VITAL', 'ESSENTIAL', 'DESIRABLE']

/** Purchase priority: due within 30 days and vital or essential is High, due but desirable is Medium, later is Low. */
export function priorityOf(criticality: string, daysUntilDue: number): Priority {
  if (daysUntilDue > 30) return 'Low'
  return criticality === 'DESIRABLE' ? 'Medium' : 'High'
}

/** Most urgent first: priority, then criticality, then the spare that runs out soonest. */
export function comparePriority(
  a: { priority: Priority; criticality: string; runsOut: string | null },
  b: { priority: Priority; criticality: string; runsOut: string | null },
): number {
  const order: Priority[] = ['High', 'Medium', 'Low']
  return (
    order.indexOf(a.priority) - order.indexOf(b.priority) ||
    CRITICALITY.indexOf(a.criticality) - CRITICALITY.indexOf(b.criticality) ||
    (a.runsOut ?? '9999').localeCompare(b.runsOut ?? '9999')
  )
}
