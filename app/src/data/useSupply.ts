import { useMemo } from 'react'
import type { MrpInput } from './mrp'
import { useForecastReview } from './useForecastReview'
import { useTable } from './useTable'

/** Stock, open orders and daily 2026 demand of every material: the inputs for planning and stock cover. */
export function useSupply() {
  const mats = useTable('materials.json')
  const orders = useTable('pipeline_open_pos.json')
  const forecast = useTable('forecast.json')
  const review = useForecastReview()

  const inputs = useMemo(() => {
    const m = new Map<string, MrpInput>()
    const n = (v: unknown) => Number(v ?? 0) || 0
    for (const r of mats.rows ?? []) {
      m.set(String(r.material_id), { asOf: mats.meta!.asOf, available: n(r.available_qty), receipts: [], demand: [], lastYear: n(r.t12m_net_qty_calc) })
    }
    for (const r of orders.rows ?? []) m.get(String(r.material_id))?.receipts.push({ date: String(r.promised_delivery_date), qty: n(r.open_qty) })
    for (const r of forecast.rows ?? []) m.get(String(r.material_id))?.demand.push({ ds: String(r.ds), qty: n(r.adjusted) })
    for (const v of m.values()) v.demand.sort((a, b) => a.ds.localeCompare(b.ds))
    return m
  }, [mats.rows, mats.meta, orders.rows, forecast.rows])

  return {
    inputs,
    /** Materials whose 2026 forecast is far too low; plan them on 2025 use. */
    review,
    error: mats.error ?? orders.error ?? forecast.error,
    loading: !mats.rows || !orders.rows || !forecast.rows,
  }
}
