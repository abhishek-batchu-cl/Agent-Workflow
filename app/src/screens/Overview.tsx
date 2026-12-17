import { useMemo, useState } from 'react'
import { useApp } from '../app/state'
import { useTable } from '../data/useTable'
import { applyFilters, groupCount, groupSum, inTotals, qtyByUnit, sum, turnover } from '../data/selectors'
import { Card, Note, SectionTitle, Skeleton, Tile, ErrorNote, Details } from '../components/ui'
import { Chart } from '../components/Chart'
import { inrFull, inrShort, num } from '../data/format'
import type { Row } from '../data/types'
import { label } from '../data/labels'

// Stock health colours: green is healthy, red is a shortage, amber and violet are money tied up.
const STATUS_COLOR: Record<string, string> = {
  HEALTHY: '#2f9e6e',
  CRITICAL_SHORTAGE: '#c8372d',
  UNDERSTOCK: '#e08a1e',
  OVERSTOCK: '#3a6fd8',
  DOH_OVER_180: '#8a63d2',
}

export function Overview() {
  const { filters, go } = useApp()
  const [view, setView] = useState<'qty' | 'value'>('qty')
  const mats = useTable('materials.json')
  const status = useTable('insight_stock_status.json')
  const cons = useTable('consumption_daily.json')
  const kpis = useTable('insight_kpis.json')

  const rows = useMemo(() => (mats.rows ? applyFilters(inTotals(mats.rows), filters) : []), [mats.rows, filters])

  const value = sum(rows, 'inventory_value_inr')
  const over = rows.filter((r) => Number(r.excess_qty ?? 0) > 0)

  // Turnover: trailing-12-month issue value / inventory value, both at the as-of date.
  const annualConsumptionValue = useMemo(
    () => rows.reduce((a, r) => a + Number(r.t12m_net_qty_calc ?? 0) * Number(r.unit_cost_inr ?? 0), 0),
    [rows],
  )
  const turns = turnover(annualConsumptionValue, value)
  // Plant days on hand: closing inventory / trailing-12-month consumption x 365 (same basis as the KPI page).
  // A per-item value-weighted average is skewed by slow items with no demand (one shows 138,254 days).
  const doh = turns ? 365 / turns : null

  const statusRows = useMemo(() => (status.rows ? applyFilters(status.rows, filters) : []), [status.rows, filters])
  const byStatus = useMemo(() => {
    const g = view === 'qty' ? groupCount(statusRows, 'status') : groupSum(statusRows, 'status', 'inventory_value_inr')
    return g.map((x) => [x.key, x.value] as const)
  }, [statusRows, view])

  // Pieces, litres and sets cannot be added together, so quantity means the number of spares.
  const measure = (by: string) => (view === 'qty' ? groupCount(rows, by) : groupSum(rows, by, 'inventory_value_inr'))
  const byClass = measure('rule_class')
  const byGroup = measure('material_group').slice(0, 10)
  const total = view === 'qty' ? rows.length : value
  const full = (v: number) => (view === 'qty' ? `${v} spares` : inrFull(v))
  const short = (v: number) => (view === 'qty' ? String(v) : inrShort(v))
  const shown = view === 'qty' ? 'Number of spares' : 'Inventory value'

  const kpiHistory = useMemo(() => {
    const h = (kpis.meta as unknown as { history?: Record<string, { month: string; value: number }[]> } | null)?.history
    return h?.GROSS_INVENTORY_VALUE_INR ?? []
  }, [kpis.meta])

  // Monthly net consumption quantity, EA-only series is not summable across UoM:
  // the chart is value-free and split per UoM.
  const consByUom = useMemo(() => monthlyByUom(cons.rows ?? []), [cons.rows])

  if (mats.error) return <ErrorNote message={mats.error} />
  if (mats.loading || !mats.rows) return <Skeleton rows={5} />

  return (
    <div className="space-y-6">
      <SectionTitle
        title="Inventory at a glance"
        sub="How much inventory is held, how fast it turns, and where it sits."
      />
      <Details>Turnover: trailing 12-month consumption value ÷ inventory value. Days on hand: 365 ÷ turnover. Overstocked: available stock above 1.5 times the maximum; the excess is the part above the maximum. Quantity charts count spares, because pieces, litres and sets cannot be added together. Tiles follow the filters.</Details>

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Spares in stock" value={String(rows.length)} unit="spares" title={`Worth ${inrFull(value)}`} sub={qtyByUnit(rows, (r) => Number(r.available_qty ?? 0))} />
        <Tile
          label="Inventory turnover"
          value={turns === null ? '--' : num(turns, 2)}
          unit="x / yr"
          sub="Times inventory is used up in a year"
          tone={turns !== null && turns >= 1 ? 'good' : 'warn'}
        />
        <Tile
          label="Days on hand"
          value={doh === null ? '--' : num(doh, 1)}
          unit="days"
          sub="How long current stock would last"
          tone={doh !== null && doh > 180 ? 'bad' : 'neutral'}
        />
        <Tile
          label="Overstocked"
          value={String(over.length)}
          unit="spares"
          title={`Excess worth ${inrFull(sum(over, 'excess_value_inr'))}`}
          sub={over.length ? `${qtyByUnit(over, (r) => Number(r.excess_qty ?? 0))} above maximum` : 'None above the maximum level'}
          tone="warn"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Chart measure">
        <span className="text-sm text-muted">Show charts by</span>
        <button className={`btn ${view === 'qty' ? 'btn-primary' : ''}`} aria-pressed={view === 'qty'} onClick={() => setView('qty')}>
          Quantity
        </button>
        <button className={`btn ${view === 'value' ? 'btn-primary' : ''}`} aria-pressed={view === 'value'} onClick={() => setView('value')}>
          Value
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionTitle title={`${shown} by movement class`} sub="Active, slow-moving, non-moving and obsolete spares." />
          <Chart
            ariaLabel={`${shown} by movement class`}
            height={280}
            option={{
              tooltip: {
                trigger: 'axis',
                valueFormatter: full,
              },
              xAxis: { type: 'category', data: byClass.map((d) => label(d.key)), axisLabel: { interval: 0 } },
              yAxis: { type: 'value', axisLabel: { formatter: short } },
              series: [{ type: 'bar', label: { show: true, position: 'top', formatter: (p: { value: number }) => short(p.value) }, data: byClass.map((d) => d.value), barMaxWidth: 48 }],
            }}
          />
                  </Card>

        <Card>
          <SectionTitle title="Stock health" sub={view === 'qty' ? 'Share of spares by stock health.' : 'Share of inventory value by stock health.'} />
          <Chart
            ariaLabel={`${shown} by stock status`}
            height={280}
            option={{
              tooltip: { trigger: 'item', valueFormatter: full },
              legend: { bottom: 0, textStyle: { fontSize: 11 } },
              series: [
                {
                  type: 'pie',
                  radius: ['46%', '70%'],
                  itemStyle: { borderWidth: 2, borderColor: 'transparent' },
                  label: { formatter: (p: { value: number }) => short(p.value) },
                  data: [
                    { name: 'Healthy', value: Math.max(0, total - byStatus.reduce((a, [, v]) => a + v, 0)), itemStyle: { color: STATUS_COLOR.HEALTHY } },
                    ...byStatus.map(([k, v]) => ({ name: label(k), value: v, itemStyle: { color: STATUS_COLOR[k] } })),
                  ],
                },
              ],
            }}
          />
          <Note>
            <button className="underline text-accent" onClick={() => go('stock-status')}>
              Open stock health
            </button>
          </Note>
        </Card>
      </div>

      <Card>
        <SectionTitle title="Gross inventory value, month end" sub="Month-end inventory value since 2022. Shown in rupees because the scope's 10% reduction target is set on value." />
        <Chart
          ariaLabel="Gross inventory value by month"
          height={280}
          option={{
            tooltip: { trigger: 'axis', valueFormatter: (v: number) => inrFull(v) },
            xAxis: { type: 'category', data: kpiHistory.map((d) => d.month) },
            yAxis: { type: 'value', axisLabel: { formatter: (v: number) => inrShort(v) } },
            series: [{ type: 'line', smooth: true, showSymbol: false, areaStyle: { opacity: 0.08 }, data: kpiHistory.map((d) => d.value) }],
          }}
        />
      </Card>

      <Card>
        <SectionTitle
          title="Consumption by month"
          sub="Issues less returns, by unit of measure."
        />
        {cons.loading ? (
          <Skeleton rows={2} />
        ) : (
          <Chart
            ariaLabel="Net consumption quantity by month and unit of measure"
            height={280}
            option={{
              tooltip: { trigger: 'axis' },
              legend: { top: 0 },
              xAxis: { type: 'category', data: consByUom.months },
              yAxis: { type: 'value' },
              series: consByUom.series.map((s) => ({ name: s.uom, type: 'line', showSymbol: false, data: s.data })),
            }}
          />
        )}
      </Card>

      <Card>
        <SectionTitle title={`${shown} by material group`} sub="The ten largest groups." />
        <Chart
          ariaLabel={`${shown} by material group`}
          height={320}
          option={{
            tooltip: { trigger: 'axis', valueFormatter: full },
            grid: { left: 8, right: 56, top: 8, bottom: 8, containLabel: true },
            xAxis: { type: 'value', axisLabel: { formatter: short } },
            yAxis: { type: 'category', data: byGroup.map((d) => label(d.key)).reverse() },
            series: [{ type: 'bar', data: byGroup.map((d) => d.value).reverse(), barMaxWidth: 20 }],
          }}
        />
      </Card>
    </div>
  )
}

function monthlyByUom(rows: Row[]): { months: string[]; series: { uom: string; data: number[] }[] } {
  const months = new Set<string>()
  const acc = new Map<string, Map<string, number>>()
  for (const r of rows) {
    const d = String(r.posting_date ?? '')
    if (!d) continue
    const m = d.slice(0, 7)
    months.add(m)
    const u = String(r.uom ?? '')
    if (!acc.has(u)) acc.set(u, new Map())
    const mm = acc.get(u)!
    mm.set(m, (mm.get(m) ?? 0) + Number(r.net_qty ?? 0))
  }
  const ms = [...months].sort()
  return {
    months: ms,
    series: [...acc.entries()].map(([uom, mm]) => ({ uom, data: ms.map((m) => Number((mm.get(m) ?? 0).toFixed(3))) })),
  }
}
