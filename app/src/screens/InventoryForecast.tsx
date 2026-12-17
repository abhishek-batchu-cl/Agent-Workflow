import { useDoc, useTable } from '../data/useTable'
import { Badge, Card, ErrorNote, Note, SectionTitle, Skeleton, Tile, Details } from '../components/ui'
import { useApp } from '../app/state'
import { Chart } from '../components/Chart'
import { DataTable, type Col } from '../components/DataTable'
import { dateStr, inrFull, inrShort, pct, qty } from '../data/format'
import { label } from '../data/labels'
import type { Row } from '../data/types'

interface Doc {
  columns: string[]
  rows: unknown[][]
  method: string
  stock_outs: { material_id: string; first_month: string; unmet_qty: number; unmet_value_inr: number; criticality: string }[]
  backtest: { month: string; predicted_closing_value_inr: number; actual_closing_value_inr: number; abs_pct_error: number; no_change_abs_pct_error: number }[]
}

export function InventoryForecast() {
  const { go } = useApp()
  const d = useDoc<Doc>('insight_inventory_forecast.json')
  const advice = useTable('insight_pr_advice.json')
  if (d.error) return <ErrorNote message={d.error} />
  if (d.loading || !d.data) return <Skeleton rows={4} />

  const rows: Row[] = d.data.rows.map((r) => {
    const o: Row = {}
    d.data!.columns.forEach((c, i) => (o[c] = r[i]))
    return o
  })

  const cols: Col[] = [
    { key: 'month', label: 'Month end' },
    { key: 'projected_opening_value_inr', label: 'Opening', align: 'right', format: (v) => inrShort(Number(v ?? 0)), title: (v) => inrFull(Number(v ?? 0)) },
    { key: 'receipts_value_inr', label: 'Receipts', align: 'right', format: (v) => inrShort(Number(v ?? 0)), title: (v) => inrFull(Number(v ?? 0)) },
    { key: 'forecast_consumption_value_inr', label: 'Forecast consumption', align: 'right', format: (v) => inrShort(Number(v ?? 0)), title: (v) => inrFull(Number(v ?? 0)) },
    { key: 'projected_closing_value_inr', label: 'Projected closing', align: 'right', format: (v) => inrShort(Number(v ?? 0)), title: (v) => inrFull(Number(v ?? 0)) },
    { key: 'lines_at_zero', label: 'Spares at zero', align: 'right' },
  ]

  const btCols: Col[] = [
    { key: 'month', label: 'Month' },
    { key: 'predicted_closing_value_inr', label: 'Predicted closing', align: 'right', format: (v) => inrShort(Number(v ?? 0)), title: (v) => inrFull(Number(v ?? 0)) },
    { key: 'actual_closing_value_inr', label: 'Actual closing', align: 'right', format: (v) => inrShort(Number(v ?? 0)), title: (v) => inrFull(Number(v ?? 0)) },
    { key: 'abs_pct_error', label: 'Absolute error', align: 'right', format: (v) => pct(Number(v ?? 0) * 100, 2), tone: (v) => (Number(v ?? 0) > 0.1 ? 'warn' : 'good') },
    { key: 'no_change_abs_pct_error', label: 'Error if stock stayed the same', align: 'right', format: (v) => pct(Number(v ?? 0) * 100, 2) },
  ]

  const rank = ['VITAL', 'ESSENTIAL', 'DESIRABLE']
  const orderBy = new Map((advice.rows ?? []).map((r) => [String(r.material_id), r.pr_date]))
  const outs: Row[] = [...d.data.stock_outs]
    .sort((a, b) => rank.indexOf(a.criticality) - rank.indexOf(b.criticality) || a.first_month.localeCompare(b.first_month) || b.unmet_value_inr - a.unmet_value_inr)
    .map((o) => ({ ...o, order_by: orderBy.get(o.material_id) ?? null }))
  const outCols: Col[] = [
    { key: 'material_id', label: 'Material' },
    { key: 'material_description', label: 'Description' },
    { key: 'criticality', label: 'Criticality', format: label, tone: (v) => (v === 'VITAL' ? 'bad' : undefined) },
    { key: 'first_month', label: 'Runs out in' },
    { key: 'unmet_qty', label: 'Demand not met by 31 Mar', align: 'right', format: (v, r) => qty(Math.round(Number(v)), String(r.uom)) },
    { key: 'unmet_value_inr', label: 'Value', align: 'right', format: (v) => inrShort(Number(v)), title: (v) => inrFull(Number(v)) },
    { key: 'order_by', label: 'Advised order date', format: (v) => (v ? dateStr(String(v)) : 'Not in the advice'), tone: (v) => (v ? undefined : 'bad') },
  ]

  const bt = d.data.backtest as unknown as Row[]
  const mean = (of: (b: Doc['backtest'][number]) => number) => d.data!.backtest.reduce((a, b) => a + of(b), 0) / (d.data!.backtest.length || 1)
  const accuracy = 100 - mean((b) => b.abs_pct_error) * 100
  const noChange = 100 - mean((b) => b.no_change_abs_pct_error) * 100

  return (
    <div className="space-y-6">
      <SectionTitle
        title="Inventory forecast"
        sub="Which spares will run out in the next three months if nothing new is ordered, and what will the rest be worth?"
        right={<Badge tone="info">Prediction</Badge>}
      />
      <Details>Projected month-end inventory value for the next three month ends: opening plus orders already placed, less forecast consumption. A spare cannot go below zero. New orders are not included, so part of the fall is stock running out.</Details>

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
        <Tile label="Spares that run out" value={String(outs.length)} unit="spares" sub="By 31 March, without new orders" tone="bad" />
        <Tile label="Vital spares among them" value={String(outs.filter((o) => o.criticality === 'VITAL').length)} unit="spares" sub="These can stop the plant" tone="bad" />
        <Tile label="Demand that cannot be met" value={inrShort(d.data.stock_outs.reduce((a, o) => a + o.unmet_value_inr, 0))} sub="Value at unit cost; quantities are in the list" tone="warn" />
      </div>

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle
            title="Spares that run out"
            sub="Vital spares first. Orders already past their promised date are not counted as arriving, so chasing them can prevent some of these."
            right={
              <button className="btn" onClick={() => go('pr')}>
                Open purchase advice
              </button>
            }
          />
        </div>
        <DataTable cols={outCols} rows={outs} csvName="stock_outs" pageSize={10} />
      </Card>

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
        {rows.map((r) => (
          <Tile
            key={String(r.month)}
            label={`Projected closing ${String(r.month)}`}
            value={inrShort(Number(r.projected_closing_value_inr ?? 0))}
            title={inrFull(Number(r.projected_closing_value_inr ?? 0))}
            sub={`${String(r.lines_at_zero)} spares at zero`}
          />
        ))}
      </div>

      <Card>
        <SectionTitle title="Opening, receipts, consumption and closing" sub={d.data.method} />
        <Chart
          ariaLabel="Projected inventory value by month"
          height={300}
          option={{
            tooltip: { trigger: 'axis', valueFormatter: (v: number) => inrFull(v) },
            legend: { top: 0 },
            xAxis: { type: 'category', data: rows.map((r) => String(r.month)) },
            yAxis: { type: 'value', axisLabel: { formatter: (v: number) => inrShort(v) } },
            series: [
              { name: 'Receipts', type: 'bar', data: rows.map((r) => Number(r.receipts_value_inr ?? 0)) },
              { name: 'Forecast consumption', type: 'bar', data: rows.map((r) => -Number(r.forecast_consumption_value_inr ?? 0)) },
              { name: 'Projected closing', type: 'line', data: rows.map((r) => Number(r.projected_closing_value_inr ?? 0)) },
            ],
          }}
        />
        <Note>Consumption is drawn negative to show the direction of the movement; the closing line is the published figure.</Note>
      </Card>

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle
            title="Backtest, Oct-Dec 2025"
            sub={`Average accuracy ${pct(accuracy)}, against a 90% target. Assuming stock stays the same scores ${pct(noChange)}. The test uses only what was known on 30 Sep 2025, so orders placed later are missing.`}
            right={<Badge tone="info">Backtest</Badge>}
          />
        </div>
        <DataTable cols={btCols} rows={bt} csvName="inventory_forecast_backtest" />
      </Card>

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle title="Projection detail" />
        </div>
        <DataTable cols={cols} rows={rows} csvName="inventory_forecast" />
      </Card>
    </div>
  )
}
