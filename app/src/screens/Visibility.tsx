import { useMemo, useState } from 'react'
import { useApp } from '../app/state'
import { useTable } from '../data/useTable'
import { applyFilters, groupSum, inTotals, sum } from '../data/selectors'
import { Card, ErrorNote, SectionTitle, Skeleton, Tile, Details } from '../components/ui'
import { Chart } from '../components/Chart'
import { DataTable, type Col } from '../components/DataTable'
import { dateStr, inrFull, inrShort, num, qty } from '../data/format'
import type { Row } from '../data/types'
import { label } from '../data/labels'

const money = (v: unknown) => inrShort(Number(v ?? 0))

export function Visibility() {
  const { filters } = useApp()
  const [view, setView] = useState<'value' | 'qty'>('qty')
  const mats = useTable('materials.json')
  const wh = useTable('stock_wh.json')
  const pipeline = useTable('pipeline_open_pos.json')

  const rows = useMemo(() => (mats.rows ? applyFilters(mats.rows, filters) : []), [mats.rows, filters])
  const totalsRows = useMemo(() => inTotals(rows), [rows])
  const whRows = useMemo(() => (wh.rows ? applyFilters(wh.rows, filters) : []), [wh.rows, filters])
  const pipeRows = useMemo(() => (pipeline.rows ? applyFilters(pipeline.rows, filters) : []), [pipeline.rows, filters])

  const orders = useMemo(() => {
    const byId = new Map((mats.rows ?? []).map((m) => [m.material_id, m]))
    return pipeRows
      .map((r): Row => {
        const m = byId.get(r.material_id)
        return {
          ...r,
          material_description: m?.material_description,
          value_inr: Number(r.open_qty ?? 0) * Number(m?.unit_cost_inr ?? 0),
          days_late: r.overdue_vs_asof === true ? -Number(r.days_to_promised ?? 0) : null,
        }
      })
      .sort((a, b) => String(a.promised_delivery_date).localeCompare(String(b.promised_delivery_date)))
  }, [pipeRows, mats.rows])
  const late = orders.filter((r) => r.days_late !== null)
  const idleByWh = useMemo(() => {
    const idle = whRows.filter((r) => ['SM', 'NM', 'OBSOLETE'].includes(String(r.rule_class)))
    return {
      value: new Map(groupSum(idle, 'warehouse', 'inventory_value_inr').map((g) => [g.key, g.value])),
      count: idle.length,
    }
  }, [whRows])

  const noStock = rows.filter((r) => r.has_stock === false)
  const byWh = useMemo(() => groupSum(whRows, 'warehouse', 'inventory_value_inr'), [whRows])
  // Quantity per warehouse and unit of measure. Units are never added together, so each unit is its own series.
  const qtyByUom = useMemo(() => {
    const acc = new Map<string, Map<string, number>>()
    for (const r of whRows) {
      const u = String(r.uom ?? '')
      const w = String(r.warehouse ?? '')
      const m = acc.get(u) ?? new Map<string, number>()
      m.set(w, (m.get(w) ?? 0) + Number(r.available_qty ?? 0))
      acc.set(u, m)
    }
    return [...acc.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [whRows])

  if (mats.error) return <ErrorNote message={mats.error} />
  if (mats.loading || !mats.rows) return <Skeleton rows={5} />

  const cols: Col[] = [
    { key: 'material_id', label: 'Material' },
    { key: 'material_description', label: 'Description' },
    { key: 'material_type', label: 'Type' },
    { key: 'material_group', label: 'Group', format: label },
    { key: 'warehouse', label: 'Warehouse' },
    { key: 'uom', label: 'UoM' },
    { key: 'available_qty', label: 'Available', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    {
      key: 'inventory_value_inr',
      label: 'Value',
      align: 'right',
      format: money,
      title: (v) => inrFull(Number(v ?? 0)),
    },
    { key: 'on_order_qty', label: 'On order', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'reserved_qty', label: 'Reserved', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'blocked_qty', label: 'Blocked', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    {
      key: 'in_totals',
      label: 'In totals',
      format: (v) => (v === false ? 'No - excluded' : 'Yes'),
      tone: (v) => (v === false ? 'warn' : undefined),
    },
  ]

  const orderCols: Col[] = [
    { key: 'promised_delivery_date', label: 'Promised', format: (v) => dateStr(String(v)) },
    { key: 'days_late', label: 'Late by', align: 'right', format: (v) => (v === null ? '--' : `${String(v)} days`), tone: () => 'bad' },
    { key: 'material_id', label: 'Material' },
    { key: 'material_description', label: 'Description' },
    { key: 'open_qty', label: 'Quantity coming', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'value_inr', label: 'Value', align: 'right', format: money, title: (v) => inrFull(Number(v ?? 0)) },
    { key: 'warehouse', label: 'Warehouse' },
    { key: 'criticality', label: 'Criticality', format: label },
    { key: 'po_number', label: 'Order' },
    { key: 'supplier_id', label: 'Supplier' },
    { key: 'po_date', label: 'Ordered', format: (v) => dateStr(String(v)) },
  ]

  const openByUomMap: Record<string, number> = {}
  for (const r of pipeRows) openByUomMap[String(r.uom)] = (openByUomMap[String(r.uom)] ?? 0) + Number(r.open_qty ?? 0)
  const openByUom = Object.entries(openByUomMap).map(([u, q]) => `${qty(q, u)}`).join(', ')

  return (
    <div className="space-y-6">
      <SectionTitle
        title="Stock by warehouse"
        sub="What is held where, and what is on order."
      />
      <Details>Stock by warehouse with in-transit, on-order, reserved and blocked quantities, plus the open-order pipeline. Quantities stay in their own unit of measure.</Details>

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Tile
          label="Spares in stock"
          value={String(totalsRows.length)}
          unit="spares"
          title={inrFull(sum(totalsRows, 'inventory_value_inr'))}
          sub={`In ${byWh.length} warehouses, worth ${inrShort(sum(totalsRows, 'inventory_value_inr'))}. ${noStock.length} more have no stock.`}
        />
        <Tile label="Not being used" value={String(idleByWh.count)} unit="spares" sub="No use for more than 90 days" tone="warn" />
        <Tile
          label="Open orders"
          value={String(orders.length)}
          title={inrFull(sum(orders, 'value_inr'))}
          sub={`${openByUom || 'Nothing on order'}, worth ${inrShort(sum(orders, 'value_inr'))}`}
          tone="accent"
        />
        <Tile
          label="Late orders"
          value={String(late.length)}
          title={inrFull(sum(late, 'value_inr'))}
          sub={late.length ? `Past the promised date, worth ${inrShort(sum(late, 'value_inr'))}` : 'None past the promised date'}
          tone={late.length ? 'bad' : 'good'}
        />
      </div>

      <Card>
        <SectionTitle
          title={view === 'value' ? 'Stock value by warehouse' : 'Stock quantity by warehouse'}
          sub={view === 'value' ? 'Split into stock in use and stock not used for more than 90 days.' : 'Available quantity per unit of measure. Units are never added together, so each unit has its own bar.'}
          right={
            <div className="flex gap-2" role="group" aria-label="Chart measure">
              <button className={`btn ${view === 'value' ? 'btn-primary' : ''}`} aria-pressed={view === 'value'} onClick={() => setView('value')}>
                Value
              </button>
              <button className={`btn ${view === 'qty' ? 'btn-primary' : ''}`} aria-pressed={view === 'qty'} onClick={() => setView('qty')}>
                Quantity
              </button>
            </div>
          }
        />
        {view === 'value' ? (
          <Chart
            ariaLabel="Stock value by warehouse"
            height={300}
            option={{
              tooltip: { trigger: 'axis', valueFormatter: (v: number) => inrFull(v) },
              grid: { left: 8, right: 56, top: 32, bottom: 8, containLabel: true },
              xAxis: { type: 'value', axisLabel: { formatter: (v: number) => inrShort(v) } },
              yAxis: { type: 'category', data: byWh.map((d) => d.key).reverse() },
              legend: { top: 0 },
              series: [
                { name: 'In use', type: 'bar', stack: 'v', barMaxWidth: 22, data: byWh.map((d) => d.value - (idleByWh.value.get(d.key) ?? 0)).reverse() },
                { name: 'Not being used', type: 'bar', stack: 'v', barMaxWidth: 22, data: byWh.map((d) => idleByWh.value.get(d.key) ?? 0).reverse() },
              ],
            }}
          />
        ) : (
          <Chart
            ariaLabel="Stock quantity by warehouse and unit of measure"
            height={Math.max(300, byWh.length * 56)}
            option={{
              tooltip: { trigger: 'axis', valueFormatter: (v: number) => num(v, 0) },
              legend: { top: 0 },
              grid: { left: 8, right: 56, top: 32, bottom: 8, containLabel: true },
              xAxis: { type: 'value', axisLabel: { formatter: (v: number) => num(v, 0) } },
              yAxis: { type: 'category', data: byWh.map((d) => d.key).reverse() },
              series: qtyByUom.map(([uom, m]) => ({
                name: uom,
                type: 'bar',
                barMaxWidth: 16,
                data: byWh.map((d) => m.get(d.key) ?? 0).reverse(),
              })),
            }}
          />
        )}
      </Card>

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle title="Open orders" sub="Late orders come first. Chase these, because planning counts on them arriving." />
        </div>
        <DataTable cols={orderCols} rows={orders} csvName="open_orders" pageSize={10} emptyText="Nothing is on order under these filters." />
      </Card>

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle
            title="Material and stock register"
            sub="Materials with no stock are listed and marked; they are excluded from totals."
          />
        </div>
        <DataTable cols={cols} rows={rows} csvName="visibility_materials" />
      </Card>

    </div>
  )
}
