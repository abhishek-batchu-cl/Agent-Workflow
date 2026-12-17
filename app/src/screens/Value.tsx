import { useMemo, useState } from 'react'
import { useApp } from '../app/state'
import { useTable } from '../data/useTable'
import { applyFilters, groupSum, sum } from '../data/selectors'
import { Badge, Card, ErrorNote, Note, SectionTitle, Skeleton, Tile } from '../components/ui'
import { Chart } from '../components/Chart'
import { DataTable, type Col } from '../components/DataTable'
import { inrFull, inrShort, pct } from '../data/format'
import { label } from '../data/labels'

interface OppSummary {
  total_inventory_value_inr: number
  opportunity_value_inr: number
  opportunity_pct_of_inventory: number
  target_pct: number
  /** Lowest month-end inventory value of the past fiscal year. */
  baseline_value_inr: number
  working_capital_released_inr: Record<string, number>
  note: string
}

export function Value() {
  const { filters } = useApp()
  const opp = useTable('insight_opportunity.json')
  const [target, setTarget] = useState<number | null>(null)

  const oppRows = useMemo(() => (opp.rows ? applyFilters(opp.rows, filters) : []), [opp.rows, filters])

  if (opp.error) return <ErrorNote message={opp.error} />
  if (opp.loading) return <Skeleton rows={4} />

  const os = (opp.meta as unknown as { summary?: OppSummary } | null)?.summary
  const targetPct = target ?? os?.target_pct ?? 10
  const targetValue = (os?.baseline_value_inr ?? 0) * (1 - targetPct / 100)
  const cutNeeded = Math.max(0, (os?.total_inventory_value_inr ?? 0) - targetValue)
  const surplus = (os?.opportunity_value_inr ?? 0) - cutNeeded

  const byCat = groupSum(oppRows, 'category', 'opportunity_value_inr')
  const wc = os?.working_capital_released_inr ?? {}

  const oppCols: Col[] = [
    { key: 'material_id', label: 'Material' },
    { key: 'material_description', label: 'Description' },
    { key: 'material_type', label: 'Type' },
    { key: 'material_group', label: 'Group', format: label },
    { key: 'category', label: 'Category', format: label, tone: () => 'warn' },
    { key: 'opportunity_value_inr', label: 'Opportunity', align: 'right', format: (v) => inrShort(Number(v ?? 0)), title: (v) => inrFull(Number(v ?? 0)) },
  ]

  const oppTotal = sum(oppRows, 'opportunity_value_inr')

  return (
    <div className="space-y-6">
      <SectionTitle title="Savings and opportunity" sub="How much working capital sits in excess and idle stock, and whether it is enough to meet the target." />

      <Card>
        <SectionTitle
          title="Opportunity against target"
          sub={`The scope of work asks for at least 10% below the lowest month end of last fiscal year (${inrShort(os?.baseline_value_inr ?? 0)}).`}
          right={
            <div className="flex items-center gap-2">
              <label className="text-xs text-muted" htmlFor="tgt">
                Target cut %
              </label>
              <input
                id="tgt"
                className="ctl w-20 num"
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={targetPct}
                onChange={(e) => setTarget(Number(e.target.value))}
              />
            </div>
          }
        />
        <div className="grid gap-4 sm:grid-cols-3 mb-4">
          <Tile label="Opportunity, all materials" value={inrShort(os?.opportunity_value_inr ?? 0)} title={inrFull(os?.opportunity_value_inr ?? 0)} sub={pct(os?.opportunity_pct_of_inventory ?? 0) + ' of inventory'} />
          <Tile label="Cut needed" value={inrShort(cutNeeded)} title={inrFull(cutNeeded)} sub={`From ${inrShort(os?.total_inventory_value_inr ?? 0)} today to ${inrShort(targetValue)}`} tone="accent" />
          <Tile
            label={surplus >= 0 ? 'Opportunity beyond the target' : 'Short of the target'}
            value={inrShort(Math.abs(surplus))}
            title={inrFull(Math.abs(surplus))}
            sub={surplus >= 0 ? 'Enough excess and idle stock to meet it' : 'Excess and idle stock alone cannot meet it'}
            tone={surplus >= 0 ? 'good' : 'bad'}
          />
        </div>
        <Chart
          ariaLabel="Working capital released over 3, 6 and 12 months"
          height={260}
          option={{
            tooltip: { trigger: 'axis', valueFormatter: (v: number) => inrFull(v) },
            xAxis: { type: 'category', data: Object.keys(wc) },
            yAxis: { type: 'value', axisLabel: { formatter: (v: number) => inrShort(v) } },
            series: [{ type: 'bar', barMaxWidth: 48, data: Object.values(wc) }],
          }}
        />
        <Note>Release is phased 30%, 60% and 100% over 3, 6 and 12 months. All-material figures, not filtered.</Note>
      </Card>

      <Card>
        <SectionTitle title="Opportunity by category" right={<Badge tone="info">Follows filters</Badge>} />
        <Chart
          ariaLabel="Opportunity value by category"
          height={240}
          option={{
            tooltip: { trigger: 'axis', valueFormatter: (v: number) => inrFull(v) },
            xAxis: { type: 'category', data: byCat.map((b) => label(b.key)) },
            yAxis: { type: 'value', axisLabel: { formatter: (v: number) => inrShort(v) } },
            series: [{ type: 'bar', barMaxWidth: 60, data: byCat.map((b) => b.value) }],
          }}
        />
      </Card>

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle title="Opportunity by material" sub={`${oppRows.length} materials worth ${inrShort(oppTotal)} under the current filters. ${os?.note ?? ''}`} />
        </div>
        <DataTable cols={oppCols} rows={oppRows} csvName="opportunity" pageSize={15} />
      </Card>
    </div>
  )
}
