import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { objectify } from './load'
import { addDays, checkParams, roundOrder, runMrp, type MrpInput, type MrpParams } from './mrp'
import type { Row, Tabular } from './types'

const P: MrpParams = {
  mrpType: 'VB',
  reorderPoint: 60,
  safetyStock: 20,
  maxStock: 100,
  lotRule: 'MAX',
  demandBasis: 'FORECAST',
  fixedQty: 50,
  minOrderQty: 10,
  orderMultiple: 5,
  leadTimeDays: 4,
}
const demand = (perDay: number, days: number) => Array.from({ length: days }, (_, i) => ({ ds: addDays('2026-01-01', i), qty: perDay }))
const input = (o: Partial<MrpInput> = {}): MrpInput => ({ asOf: '2025-12-31', available: 100, receipts: [], demand: demand(10, 10), ...o })

describe('reorder point planning (VB)', () => {
  it('orders up to maximum on the day the position reaches the reorder point', () => {
    const r = runMrp(input(), P)
    expect(r.prs[0]).toEqual({ prDate: '2026-01-04', deliveryDate: '2026-01-08', qty: 40, late: false })
    expect(r.days.find((d) => d.ds === '2026-01-08')?.received).toBe(40)
    expect(r.shortDays).toBe(0)
  })
  it('orders on the run date when stock is already below the reorder point', () => {
    expect(runMrp(input({ available: 50 }), P).prs[0]).toMatchObject({ prDate: '2025-12-31', qty: 50 })
  })
  it('counts open orders, so stock that is already on its way is not ordered twice', () => {
    const r = runMrp(input({ available: 50, receipts: [{ date: '2026-01-02', qty: 50 }] }), P)
    expect(r.prs[0].prDate).toBe('2026-01-04')
  })
  it('repeats a fixed quantity until the position is above the reorder point', () => {
    expect(runMrp(input({ available: 0, demand: demand(0, 1) }), { ...P, lotRule: 'FIXED', fixedQty: 30 }).prs[0].qty).toBe(90)
  })
  it('plans on last year’s average use when asked to', () => {
    const r = runMrp(input({ demand: demand(0, 10), lastYear: 3650 }), { ...P, demandBasis: 'LAST_YEAR' })
    expect(r.prs[0].prDate).toBe('2026-01-04')
  })
  it('reports the days stock cannot cover demand', () => {
    const r = runMrp(input({ available: 20 }), { ...P, leadTimeDays: 5 })
    expect(r.firstShort).toBe('2026-01-03')
    expect(r.shortDays).toBe(2)
  })
})

describe('planned demand (PD)', () => {
  const pd: MrpParams = { ...P, mrpType: 'PD', orderMultiple: 1, minOrderQty: 0 }
  it('times the order so it lands before stock falls below safety stock', () => {
    const r = runMrp(input(), pd)
    expect(r.prs[0]).toEqual({ prDate: '2026-01-05', deliveryDate: '2026-01-09', qty: 90, late: false })
    expect(Math.min(...r.days.map((d) => d.stock))).toBeGreaterThanOrEqual(pd.safetyStock)
  })
  it("covers one calendar month's need with one order", () => {
    const r = runMrp(input({ demand: demand(10, 40) }), { ...pd, lotRule: 'MONTH' })
    expect(r.prs.map((p) => p.qty)).toEqual([230, 90])
  })
  it('marks an order late when the lead time no longer fits', () => {
    const r = runMrp(input({ available: 30 }), pd)
    expect(r.prs[0]).toMatchObject({ prDate: '2025-12-31', deliveryDate: '2026-01-04', late: true })
  })
})

describe('parameters', () => {
  it('plans nothing for a material set to no planning', () => {
    expect(runMrp(input({ available: 0 }), { ...P, mrpType: 'ND' }).prs).toEqual([])
  })
  it('applies minimum order and order multiple', () => {
    expect(roundOrder(3, P)).toBe(10)
    expect(roundOrder(41, P)).toBe(45)
  })
  it('rejects values that cannot be planned', () => {
    expect(checkParams(P)).toEqual([])
    expect(checkParams({ ...P, maxStock: 60 })).toHaveLength(1)
    expect(checkParams({ ...P, leadTimeDays: NaN }).length).toBeGreaterThan(0)
    expect(() => runMrp(input(), { ...P, lotRule: 'FIXED', fixedQty: 0 })).toThrow()
  })
})

describe('against the published purchase advice', () => {
  const read = (f: string): Row[] => objectify(JSON.parse(readFileSync(resolve(__dirname, '../../../public/data', f), 'utf8')) as Tabular)

  it('gives the same order date and quantity with the current plant settings', () => {
    const mats = new Map(read('materials.json').map((r) => [String(r.material_id), r]))
    const orders = read('pipeline_open_pos.json')
    const forecast = read('forecast.json')
    const differences: string[] = []
    for (const a of read('insight_pr_advice.json')) {
      const id = String(a.material_id)
      const m = mats.get(id)!
      const r = runMrp(
        {
          asOf: '2025-12-31',
          available: Number(m.available_qty),
          receipts: orders.filter((o) => o.material_id === id).map((o) => ({ date: String(o.promised_delivery_date), qty: Number(o.open_qty) })),
          demand: forecast.filter((f) => f.material_id === id).map((f) => ({ ds: String(f.ds), qty: Number(f.adjusted) })),
        },
        {
          ...P,
          reorderPoint: Number(m.reorder_point_qty),
          safetyStock: Number(m.safety_stock_qty),
          maxStock: Number(m.max_stock_qty),
          minOrderQty: Number(m.min_order_qty),
          orderMultiple: Number(m.order_multiple),
          leadTimeDays: Number(m.planned_delivery_days),
        },
      )
      const pr = r.prs[0]
      // The advice sizes the order from the reorder point; the run sizes it from that day's position, up to a day's demand lower.
      const dayDemand = Math.max(...r.days.map((d) => d.demand))
      const slack = dayDemand + Number(m.order_multiple)
      if (!pr || pr.prDate !== a.pr_date || Math.abs(pr.qty - Number(a.recommended_qty)) > slack) {
        differences.push(`${id}: run ${pr?.prDate} ${pr?.qty}, advice ${a.pr_date} ${a.recommended_qty}`)
      }
    }
    // HZL1003758 shows 9,489 on order in the stock record, but no open purchase order exists for it, so MRP does not count it.
    expect(differences.map((d) => d.split(':')[0])).toEqual(['HZL1003758'])
  })
})
