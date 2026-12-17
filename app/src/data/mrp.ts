// Material requirements planning for one material, day by day over the published 2026 forecast.
// Follows the two common SAP planning methods: VB (reorder point) and PD (planned demand).

export type MrpType = 'VB' | 'PD' | 'ND'
export type LotRule = 'MAX' | 'MONTH' | 'FIXED'
export type DemandBasis = 'FORECAST' | 'LAST_YEAR'

export interface MrpParams {
  mrpType: MrpType
  reorderPoint: number
  safetyStock: number
  maxStock: number
  lotRule: LotRule
  /** LAST_YEAR spreads 2025 use evenly, for a spare whose 2026 forecast cannot be trusted. */
  demandBasis: DemandBasis
  fixedQty: number
  minOrderQty: number
  orderMultiple: number
  leadTimeDays: number
}

export interface Receipt {
  date: string
  qty: number
}

export interface MrpInput {
  /** Run date: the stock is the closing stock of this day. */
  asOf: string
  available: number
  receipts: Receipt[]
  /** Daily demand, in date order, from the day after asOf. */
  demand: { ds: string; qty: number }[]
  /** Total 2025 use, for the LAST_YEAR basis. */
  lastYear?: number
}

export interface PlannedPr {
  prDate: string
  deliveryDate: string
  qty: number
  /** The order should have been raised before the run date. */
  late: boolean
}

export interface MrpDay {
  ds: string
  demand: number
  received: number
  /** Projected stock on hand; below zero is demand that cannot be met. */
  stock: number
}

export interface MrpResult {
  prs: PlannedPr[]
  days: MrpDay[]
  shortDays: number
  firstShort: string | null
}

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Problems that stop a run, in plain words. Empty when the parameters are usable. */
export function checkParams(p: MrpParams): string[] {
  const out: string[] = []
  if (p.mrpType === 'ND') return out
  const numbers = [p.reorderPoint, p.safetyStock, p.maxStock, p.fixedQty, p.minOrderQty, p.orderMultiple, p.leadTimeDays]
  if (numbers.some((v) => !Number.isFinite(v) || v < 0)) out.push('Every value must be a number, zero or more.')
  if (!Number.isInteger(p.leadTimeDays)) out.push('Lead time must be a whole number of days.')
  const floor = p.mrpType === 'VB' ? p.reorderPoint : p.safetyStock
  if (p.lotRule === 'MAX' && p.maxStock <= floor) {
    out.push(`Maximum stock must be above the ${p.mrpType === 'VB' ? 'reorder point' : 'safety stock'}.`)
  }
  if (p.lotRule === 'FIXED' && p.fixedQty <= 0) out.push('Fixed order quantity must be above zero.')
  if (p.lotRule === 'MONTH' && p.mrpType === 'VB') out.push("One month's need works only with planned demand.")
  return out
}

/** Apply the minimum order quantity, then round up to the order multiple. */
export function roundOrder(qty: number, p: MrpParams): number {
  const multiple = p.orderMultiple > 0 ? p.orderMultiple : 1
  return Math.ceil(Math.max(qty, p.minOrderQty) / multiple - 1e-9) * multiple
}

export function runMrp(given: MrpInput, p: MrpParams): MrpResult {
  const problems = checkParams(p)
  if (problems.length) throw new Error(problems.join(' '))
  const daily = (given.lastYear ?? 0) / 365
  const input = p.demandBasis === 'LAST_YEAR' ? { ...given, demand: given.demand.map((d) => ({ ...d, qty: daily })) } : given

  const prs = p.mrpType === 'VB' ? planReorderPoint(input, p) : p.mrpType === 'PD' ? planDemand(input, p) : []

  // Project the stock that will really be on the shelf: orders count only from their delivery date.
  const arriving = new Map<string, number>()
  const first = input.demand[0]?.ds ?? input.asOf
  for (const r of [...input.receipts, ...prs.map((x) => ({ date: x.deliveryDate, qty: x.qty }))]) {
    const ds = r.date < first ? first : r.date
    arriving.set(ds, (arriving.get(ds) ?? 0) + r.qty)
  }
  let stock = input.available
  const days = input.demand.map(({ ds, qty }) => {
    const received = arriving.get(ds) ?? 0
    stock += received - qty
    return { ds, demand: qty, received, stock }
  })
  const short = days.filter((d) => d.stock < 0)
  return { prs, days, shortDays: short.length, firstShort: short[0]?.ds ?? null }
}

/** VB: raise an order when stock plus everything on order reaches the reorder point. */
function planReorderPoint(input: MrpInput, p: MrpParams): PlannedPr[] {
  const prs: PlannedPr[] = []
  let position = input.available + input.receipts.reduce((a, r) => a + r.qty, 0)
  const check = (ds: string) => {
    if (position > p.reorderPoint) return
    const gap = p.reorderPoint - position
    const raw = p.lotRule === 'FIXED' ? (Math.floor(gap / p.fixedQty) + 1) * p.fixedQty : p.maxStock - position
    const qty = roundOrder(raw, p)
    prs.push({ prDate: ds, deliveryDate: addDays(ds, p.leadTimeDays), qty, late: false })
    position += qty
  }
  check(input.asOf)
  for (const d of input.demand) {
    position -= d.qty
    check(d.ds)
  }
  return prs
}

/** PD: raise orders so that each one lands on the day stock would fall below safety stock. */
function planDemand(input: MrpInput, p: MrpParams): PlannedPr[] {
  const first = input.demand[0]?.ds ?? input.asOf
  const due = new Map<string, number>()
  for (const r of input.receipts) {
    const ds = r.date < first ? first : r.date
    due.set(ds, (due.get(ds) ?? 0) + r.qty)
  }
  // Net stock without any new order, then add the orders as they are planned.
  let running = input.available
  const net = input.demand.map((d) => (running += (due.get(d.ds) ?? 0) - d.qty))

  const prs: PlannedPr[] = []
  let ordered = 0
  input.demand.forEach((d, i) => {
    const shortage = p.safetyStock - (net[i] + ordered)
    if (shortage <= 0) return
    let raw = shortage
    if (p.lotRule === 'MAX') raw = p.maxStock - (net[i] + ordered)
    if (p.lotRule === 'FIXED') raw = Math.ceil(shortage / p.fixedQty) * p.fixedQty
    if (p.lotRule === 'MONTH') {
      const month = d.ds.slice(0, 7)
      for (let k = i; k < net.length && input.demand[k].ds.startsWith(month); k++) raw = Math.max(raw, p.safetyStock - (net[k] + ordered))
    }
    const qty = roundOrder(raw, p)
    const ideal = addDays(d.ds, -p.leadTimeDays)
    const late = ideal < input.asOf
    const prDate = late ? input.asOf : ideal
    prs.push({ prDate, deliveryDate: addDays(prDate, p.leadTimeDays), qty, late })
    ordered += qty
  })
  return prs
}

// Parameters people changed, and the requisitions sent to Purchase advice, are kept in this browser.
export interface MrpRequisition {
  qty: number
  prDate: string
  deliveryDate: string
}

const PARAMS_KEY = 'hzl-mrp-params-v1'
const PRS_KEY = 'hzl-mrp-prs-v1'

function load<T>(key: string): Record<string, T> {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, T>
  } catch {
    return {}
  }
}

export const loadMrpParams = () => load<MrpParams>(PARAMS_KEY)
export const saveMrpParams = (v: Record<string, MrpParams>) => localStorage.setItem(PARAMS_KEY, JSON.stringify(v))
export const loadMrpPrs = () => load<MrpRequisition>(PRS_KEY)
export const saveMrpPrs = (v: Record<string, MrpRequisition>) => localStorage.setItem(PRS_KEY, JSON.stringify(v))
