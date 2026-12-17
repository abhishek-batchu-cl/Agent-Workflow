import { useMemo, useState } from 'react'
import { useDoc, useTable } from '../data/useTable'
import { Badge, Card, ErrorNote, Note, SectionTitle, Skeleton, Details } from '../components/ui'
import { Chart } from '../components/Chart'
import { DataTable, type Col } from '../components/DataTable'
import { inrFull, inrShort, num, pct } from '../data/format'
import type { Row } from '../data/types'
import { label } from '../data/labels'

interface KpiMeta {
  history: Record<string, { month: string; value: number }[]>
  by_dimension_kpis_1_4: Record<string, { key: string; gross_inventory_value_inr: number; nm_value_inr: number; sm_value_inr: number; obsolete_value_inr: number; nm_pct: number; sm_pct: number; obsolete_pct: number }[]>
  filters: string[]
  small_base_note: string
}

// Targets apply once the recommendations are acted on; until then a KPI short of target is the starting position.
const statusTone = (s: string) => (s === 'On track' || s === 'Met' ? 'good' : 'neutral')
// Plain names for the KPIs whose published name is technical; the others keep their published name.
const KPI_NAME: Record<string, string> = {
  5: 'Demand forecast accuracy',
  6: 'Inventory forecast accuracy',
  7: 'Slow and non-moving prediction',
  8: 'Critical spares availability',
  9: 'Reorder levels reviewed',
  10: 'Known duplicate codes found',
  11: 'PR date suggestion coverage',
  13: 'Days of inventory (NOM) reduction',
}
const kpiName = (no: unknown, name: unknown) => KPI_NAME[String(no)] ?? String(name)
const statusText = (s: unknown) => (String(s) === 'Behind' ? 'Starting position' : String(s))

export function Kpis() {
  const t = useTable('insight_kpis.json')
  const nvb = useTable('insight_now_vs_baseline.json')
  const poc = useDoc<{ label_scores: Record<string, { found: number; missed: number; false_alarms: number; label_count: number }> }>('insight_poc.json')
  const [dim, setDim] = useState('warehouse')
  const [series, setSeries] = useState('GROSS_INVENTORY_VALUE_INR')

  const meta = t.meta as unknown as KpiMeta | null
  const rows = t.rows ?? []

  const hist = useMemo(() => meta?.history?.[series] ?? [], [meta, series])
  const dimRows = useMemo(() => (meta?.by_dimension_kpis_1_4?.[dim] ?? []) as unknown as Row[], [meta, dim])

  if (t.error) return <ErrorNote message={t.error} />
  if (t.loading) return <Skeleton rows={5} />

  const dup = poc.data?.label_scores['10_duplicates']
  const fmt = (unit: string, v: unknown) => {
    if (v === null || v === undefined || v === '') return 'N/A'
    const n = Number(v)
    if (Number.isNaN(n)) return String(v)
    return unit === 'INR' ? inrShort(n) : unit === '%' ? pct(n, 1) : unit === 'days' ? `${num(n, 2)} days` : num(n, 2)
  }

  const cols: Col[] = [
    { key: 'kpi_no', label: '#', align: 'right' },
    { key: 'kpi_name', label: 'KPI', format: (v, r) => kpiName(r.kpi_no, v) },
    { key: 'unit', label: 'Unit' },
    { key: 'baseline', label: 'Baseline', align: 'right', format: (v, r) => fmt(String(r.unit), v), title: (v, r) => (String(r.unit) === 'INR' && v != null ? inrFull(Number(v)) : undefined) },
    { key: 'target', label: 'Target', align: 'right' },
    { key: 'actual', label: 'Actual', align: 'right', format: (v, r) => (r.kpi_no === 10 && dup ? `${dup.found} of ${dup.label_count} found, ${dup.missed} missed, ${dup.false_alarms} extra` : fmt(String(r.unit), v)), title: (v, r) => (String(r.unit) === 'INR' && v != null ? inrFull(Number(v)) : undefined) },
    { key: 'status', label: 'Status', format: statusText, tone: (v) => (statusTone(String(v)) === 'good' ? 'good' : undefined) },
    { key: 'period', label: 'Period' },
      ]

  const dimCols: Col[] = [
    { key: 'key', label: 'Dimension value' },
    { key: 'gross_inventory_value_inr', label: 'KPI 1 gross inventory', align: 'right', format: (v) => inrShort(Number(v ?? 0)), title: (v) => inrFull(Number(v ?? 0)) },
    { key: 'nm_value_inr', label: 'KPI 2 non moving', align: 'right', format: (v) => inrShort(Number(v ?? 0)), title: (v) => inrFull(Number(v ?? 0)) },
    { key: 'nm_pct', label: 'NM %', align: 'right', format: (v) => pct(Number(v ?? 0)) },
    { key: 'sm_value_inr', label: 'KPI 3 slow moving', align: 'right', format: (v) => inrShort(Number(v ?? 0)), title: (v) => inrFull(Number(v ?? 0)) },
    { key: 'sm_pct', label: 'SM %', align: 'right', format: (v) => pct(Number(v ?? 0)) },
    { key: 'obsolete_value_inr', label: 'Obsolete stock', align: 'right', format: (v) => inrShort(Number(v ?? 0)), title: (v) => inrFull(Number(v ?? 0)) },
    { key: 'obsolete_pct', label: 'Obsolete %', align: 'right', format: (v) => pct(Number(v ?? 0)) },
  ]

  const nvbCols: Col[] = [
    { key: 'metric', label: 'Metric' },
    { key: 'baseline', label: 'Baseline', align: 'right', format: (v) => (v === null ? 'N/A' : inrShort(Number(v))), title: (v) => (v === null ? undefined : inrFull(Number(v))) },
    { key: 'now', label: 'Now', align: 'right', format: (v) => (v === null ? 'N/A' : inrShort(Number(v))), title: (v) => (v === null ? undefined : inrFull(Number(v))) },
    { key: 'change', label: 'Change', align: 'right', format: (v) => (v === null ? 'N/A' : inrShort(Number(v))), title: (v) => (v === null ? undefined : inrFull(Number(v))), tone: (v) => (Number(v ?? 0) > 0 ? 'bad' : 'good') },
  ]

  const extra = ((nvb.meta as unknown as { extra_metrics?: { metric: string; now: number; baseline: number | null; unit: string }[] } | null)?.extra_metrics) ?? []

  return (
    <div className="space-y-6">
      <SectionTitle
        title="KPIs"
        sub="The 13 SOW KPIs: baseline, target and current value."
      />
      <Details>Baseline, target, actual, status and period for each KPI. Baselines for KPIs 1-3 are the lowest prior fiscal-year month end; KPI 4 counts only stock that became obsolete during the year, and its status compares the first nine months at a full-year rate. KPIs 5-11 have no baseline. For KPI 10, the extra pairs are not on the known list and need checking.</Details>

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        {rows.slice(0, 4).map((r) => (
          <div key={String(r.kpi_no)} className="card p-4 flex flex-col gap-1">
            <span className="text-xs font-medium text-muted uppercase tracking-wide">
              {String(r.kpi_no)}. {kpiName(r.kpi_no, r.kpi_name)}
            </span>
            <span className="num text-xl font-semibold text-fg" title={String(r.unit) === 'INR' ? inrFull(Number(r.actual)) : undefined}>
              {fmt(String(r.unit), r.actual)}
            </span>
            <span className="text-xs text-faint">
              Baseline {fmt(String(r.unit), r.baseline)} · target {String(r.target)}
            </span>
            <span className="mt-1">
              <Badge tone={statusTone(String(r.status))}>{statusText(r.status)}</Badge>
            </span>
          </div>
        ))}
      </div>

      <Card>
        <SectionTitle
          title="KPI history against target"
          sub="Month-end history of the selected KPI."
          right={
            <select className="ctl" aria-label="KPI series" value={series} onChange={(e) => setSeries(e.target.value)}>
              {Object.keys(meta?.history ?? {}).map((k) => (
                <option key={k} value={k}>
                  {label(k.replace(/_INR$/, ''))}
                </option>
              ))}
            </select>
          }
        />
        <Chart
          ariaLabel="KPI history"
          height={300}
          option={{
            tooltip: { trigger: 'axis', valueFormatter: (v: number) => (series.endsWith('_INR') ? inrFull(v) : num(v, 2)) },
            xAxis: { type: 'category', data: hist.map((h) => h.month) },
            yAxis: { type: 'value', axisLabel: { formatter: (v: number) => (series.endsWith('_INR') ? inrShort(v) : num(v, 0)) } },
            series: [{ type: 'line', smooth: true, showSymbol: false, areaStyle: { opacity: 0.08 }, data: hist.map((h) => h.value) }],
          }}
        />
      </Card>

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle title="All KPIs" />
        </div>
        <DataTable cols={cols} rows={rows} csvName="kpis" pageSize={20} />
      </Card>

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle
            title="KPIs 1-4 by dimension"
            sub={`Filters each KPI supports: ${(meta?.filters ?? []).join(', ') || '--'}.`}
            right={
              <select className="ctl" aria-label="Dimension" value={dim} onChange={(e) => setDim(e.target.value)}>
                {Object.keys(meta?.by_dimension_kpis_1_4 ?? {}).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            }
          />
        </div>
        <DataTable cols={dimCols} rows={dimRows} csvName={`kpis_by_${dim}`} pageSize={15} />
      </Card>

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle title="Now versus baseline" sub="Inventory, stock-outs, idle stock, forecast accuracy and PR date coverage." />
        </div>
        <DataTable cols={nvbCols} rows={nvb.rows ?? []} csvName="now_vs_baseline" />
        {extra.length > 0 && (
          <div className="p-4 grid gap-3 sm:grid-cols-2">
            {extra.map((e) => (
              <div key={e.metric} className="flex items-baseline justify-between border-b border-line pb-2">
                <span className="text-sm text-muted">{e.metric}</span>
                <span className="num text-sm font-medium text-fg">
                  {num(e.now, 1)}
                  {e.unit}
                  <span className="text-faint font-normal ml-2">baseline {e.baseline === null ? 'N/A' : num(e.baseline, 1)}</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Note>Small-base percentages are shown with the INR figure beside them so a large percentage on a tiny base cannot mislead.</Note>
    </div>
  )
}
