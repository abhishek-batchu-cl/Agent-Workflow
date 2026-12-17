// Selectors: filter and aggregate published rows. Never add ratios, percentages, days
// or forecast bounds together.
import { qty } from './format'
import type { Row } from './types'

export interface Filters {
  warehouse: string
  category: string
  group: string
  material: string
  materialType: string
  criticality: string
  ruleClass: string
  shutdown: string
  prType: string
}

export const EMPTY_FILTERS: Filters = {
  warehouse: 'ALL',
  category: 'ALL',
  group: 'ALL',
  material: 'ALL',
  materialType: 'ALL',
  criticality: 'ALL',
  ruleClass: 'ALL',
  shutdown: 'ALL',
  prType: 'ALL',
}

const s = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const n = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0)

/** Which filter dimensions a row set can honour, by the columns it actually has. */
export function supportedDims(cols: string[]): (keyof Filters)[] {
  const map: Record<keyof Filters, string[]> = {
    warehouse: ['warehouse'],
    category: ['business_category', 'category'],
    group: ['material_group'],
    material: ['material_id'],
    materialType: ['material_type'],
    criticality: ['criticality', 'material_criticality'],
    ruleClass: ['rule_class'],
    shutdown: ['shutdown_material', 'shutdown_material_flag', 'shutdown_driven'],
    prType: ['pr_type'],
  }
  return (Object.keys(map) as (keyof Filters)[]).filter((k) => map[k].some((c) => cols.includes(c)))
}

function firstCol(row: Row, names: string[]): string | null {
  for (const nm of names) if (nm in row) return nm
  return null
}

export function applyFilters(rows: Row[], f: Filters): Row[] {
  if (!rows.length) return rows
  const r0 = rows[0]
  const checks: [string | null, string][] = [
    [firstCol(r0, ['warehouse']), f.warehouse],
    [firstCol(r0, ['business_category', 'category']), f.category],
    [firstCol(r0, ['material_group']), f.group],
    [firstCol(r0, ['material_id']), f.material],
    [firstCol(r0, ['material_type']), f.materialType],
    [firstCol(r0, ['criticality', 'material_criticality']), f.criticality],
    [firstCol(r0, ['rule_class']), f.ruleClass],
    [firstCol(r0, ['shutdown_material', 'shutdown_material_flag', 'shutdown_driven']), f.shutdown],
    [firstCol(r0, ['pr_type']), f.prType],
  ]
  return rows.filter((row) =>
    checks.every(([col, want]) => {
      if (!col || want === 'ALL') return true
      const v = row[col]
      const got = typeof v === 'boolean' ? (v ? 'Y' : 'N') : s(v)
      return got === want
    }),
  )
}

/** Distinct, sorted option list for a column. */
export function options(rows: Row[], col: string): string[] {
  const set = new Set<string>()
  for (const r of rows) {
    const v = r[col]
    if (v === null || v === undefined || v === '') continue
    set.add(typeof v === 'boolean' ? (v ? 'Y' : 'N') : s(v))
  }
  return [...set].sort()
}

export function sum(rows: Row[], col: string): number {
  return rows.reduce((a, r) => a + n(r[col]), 0)
}

export function count(rows: Row[], pred?: (r: Row) => boolean): number {
  return pred ? rows.filter(pred).length : rows.length
}

export function groupSum(rows: Row[], by: string, col: string): { key: string; value: number }[] {
  const m = new Map<string, number>()
  for (const r of rows) {
    const k = s(r[by]) || '(blank)'
    m.set(k, (m.get(k) ?? 0) + n(r[col]))
  }
  return [...m.entries()].map(([key, value]) => ({ key, value })).sort((a, b) => b.value - a.value)
}

export function groupCount(rows: Row[], by: string): { key: string; value: number }[] {
  const m = new Map<string, number>()
  for (const r of rows) {
    const k = s(r[by]) || '(blank)'
    m.set(k, (m.get(k) ?? 0) + 1)
  }
  return [...m.entries()].map(([key, value]) => ({ key, value })).sort((a, b) => b.value - a.value)
}

/** Materials that count toward totals: published flag in_totals. */
export function inTotals(rows: Row[]): Row[] {
  return rows.filter((r) => r.in_totals !== false)
}

/** Weighted days-on-hand: value-weighted, never a plain average of days. */
export function weightedDoh(rows: Row[], dohCol = 'doh_calc', valCol = 'inventory_value_inr'): number | null {
  let w = 0
  let acc = 0
  for (const r of rows) {
    const d = n(r[dohCol])
    const v = n(r[valCol])
    if (v <= 0) continue
    acc += d * v
    w += v
  }
  return w > 0 ? acc / w : null
}

/** Inventory turnover = annual consumption value / average inventory value. */
export function turnover(annualConsumptionValue: number, avgInventoryValue: number): number | null {
  if (!avgInventoryValue) return null
  return annualConsumptionValue / avgInventoryValue
}

export function topN<T>(arr: T[], k: number): T[] {
  return arr.slice(0, k)
}

/** Daily series totals per period key (YYYY-MM or YYYY). Quantities must share a UoM. */
export function sumByPeriod(
  rows: Row[],
  dateCol: string,
  valueCol: string,
  grain: 'month' | 'year',
): { key: string; value: number }[] {
  const m = new Map<string, number>()
  for (const r of rows) {
    const d = s(r[dateCol])
    if (!d) continue
    const k = grain === 'month' ? d.slice(0, 7) : d.slice(0, 4)
    m.set(k, (m.get(k) ?? 0) + n(r[valueCol]))
  }
  return [...m.entries()].map(([key, value]) => ({ key, value })).sort((a, b) => a.key.localeCompare(b.key))
}

/** Shutdown windows as [start, end] ISO pairs, for shading charts. */
export function shutdownWindows(rows: Row[]): [string, string][] {
  return rows
    .map((r) => [s(r.planned_start_date), s(r.planned_end_date)] as [string, string])
    .filter(([a, b]) => !!a && !!b)
    .sort((a, b) => a[0].localeCompare(b[0]))
}

/** Variance = Plan - PO. Positive means under plan. */
export function variancePlanMinusPo(plan: number, po: number): number {
  return plan - po
}

const UNITS: Record<string, string> = { EA: 'pieces', L: 'litres', SET: 'sets' }

/** Quantities in different units are never added together, so each unit gets its own total. */
export function qtyByUnit(rows: Row[], of: (r: Row) => number): string {
  const m = new Map<string, number>()
  for (const r of rows) m.set(String(r.uom), (m.get(String(r.uom)) ?? 0) + of(r))
  return [...m.entries()]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([u, v]) => `${qty(Math.round(v))} ${UNITS[u] ?? u}`)
    .join(' · ')
}
