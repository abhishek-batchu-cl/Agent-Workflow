import { useMemo } from 'react'
import { useDoc } from './useTable'

interface Caveats {
  findings: { series?: { material_id: string; review_flag?: string; actual_2025_qty: number; forecast_2026_qty: number }[] }[]
}

export interface ForecastReview {
  ids: Set<string>
  /** 2025 demand of each flagged material. */
  used2025: Map<string, number>
  count: number
  /** Total 2025 demand and 2026 forecast of the flagged materials. */
  actual2025: number
  forecast2026: number
}

/** Materials whose 2026 planned-maintenance input is incomplete, so their 2026 forecast is likely understated. */
export function useForecastReview(): ForecastReview {
  const d = useDoc<Caveats>('insight_forecast_caveats.json')
  return useMemo(() => {
    const flagged = (d.data?.findings?.[0]?.series ?? []).filter((s) => s.review_flag?.startsWith('Review'))
    return {
      ids: new Set(flagged.map((s) => s.material_id)),
      used2025: new Map(flagged.map((s) => [s.material_id, s.actual_2025_qty])),
      count: flagged.length,
      actual2025: flagged.reduce((a, s) => a + s.actual_2025_qty, 0),
      forecast2026: flagged.reduce((a, s) => a + s.forecast_2026_qty, 0),
    }
  }, [d.data])
}
