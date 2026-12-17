import { useMemo } from 'react'
import { useApp } from '../app/state'
import { useTable } from '../data/useTable'
import { applyFilters, sum } from '../data/selectors'
import { Card, ErrorNote, Note, SectionTitle, Skeleton, Tile, Details } from '../components/ui'
import { DataTable, type Col } from '../components/DataTable'
import { dateStr, inrFull, inrShort, num, qty } from '../data/format'
import type { Row } from '../data/types'
import { cover, shortageAction } from '../data/cover'
import { useSupply } from '../data/useSupply'
import { label } from '../data/labels'

const tones: Record<string, 'bad' | 'warn' | 'good' | undefined> = {
  CRITICAL_SHORTAGE: 'bad',
  UNDERSTOCK: 'warn',
  OVERSTOCK: 'warn',
  HEALTHY: 'good',
}

export function StockStatus() {
  const { filters, go } = useApp()
  const supply = useSupply()
  const mats = useTable('materials.json')
  const t = useTable('insight_stock_status.json')
  const rows = useMemo(() => {
    const cost = new Map((mats.rows ?? []).map((m) => [m.material_id, Number(m.unit_cost_inr ?? 0)]))
    return (t.rows ? applyFilters(t.rows, filters) : []).map((r): Row => {
      const id = String(r.material_id)
      const input = supply.inputs.get(id)
      const short = r.status === 'UNDERSTOCK' || r.status === 'CRITICAL_SHORTAGE'
      const over = r.status === 'OVERSTOCK'
      const gap = short ? Number(r.safety_stock_qty) - Number(r.available_qty) : over ? Number(r.available_qty) - Number(r.max_stock_qty) : null
      const c = input ? cover(input, supply.review.ids.has(id)) : null
      return {
        ...r,
        gap_qty: gap,
        gap_value_inr: gap === null ? null : gap * (cost.get(r.material_id) ?? 0),
        next_date: c?.next?.date ?? null,
        next_qty: c?.next?.qty ?? null,
        next_overdue: c?.overdue ?? false,
        runs_out: c?.runsOut ?? null,
        todo: short && c ? shortageAction(c) : over ? 'Hold new orders' : 'Review: stock lasts over 180 days',
      }
    })
  }, [t.rows, mats.rows, filters, supply.inputs, supply.review.ids])

  const error = t.error ?? mats.error ?? supply.error
  if (error) return <ErrorNote message={error} />
  if (t.loading || !t.rows || supply.loading) return <Skeleton rows={5} />

  const by = (s: string) => rows.filter((r) => String(r.status) === s)
  const doh180 = rows.filter((r) => r.doh_over_180 === true)

  const cols: Col[] = [
    { key: 'material_id', label: 'Material' },
    { key: 'material_description', label: 'Description' },
    { key: 'status', label: 'Status', format: label, tone: (v) => tones[String(v)] },
    { key: 'todo', label: 'What to do', tone: (v) => (/^(Chase|Expedite|Raise)/.test(String(v)) ? 'bad' : undefined) },
    { key: 'gap_qty', label: 'Short or excess', align: 'right', format: (v, r) => (v === null ? '--' : `${qty(Math.round(Number(v)), String(r.uom ?? ''))} ${r.status === 'OVERSTOCK' ? 'over' : 'short'}`) },
    { key: 'runs_out', label: 'Lasts until', format: (v) => (v ? dateStr(String(v)) : 'Beyond 2026') },
    { key: 'next_date', label: 'Next delivery', format: (v, r) => (v ? `${dateStr(String(v))}${r.next_overdue ? ', late' : ''}` : 'None ordered'), tone: (_v, r) => (r.next_overdue ? 'bad' : undefined) },
    { key: 'next_qty', label: 'Quantity coming', align: 'right', format: (v, r) => (v === null ? '--' : qty(Number(v), String(r.uom ?? ''))) },
    { key: 'material_type', label: 'Type' },
    { key: 'material_group', label: 'Group', format: label },
    { key: 'criticality', label: 'Criticality', format: label },
    { key: 'uom', label: 'UoM' },
    { key: 'available_qty', label: 'Available', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'safety_stock_qty', label: 'Safety stock', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'reorder_point_qty', label: 'Reorder point', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'max_stock_qty', label: 'Max', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'days_on_hand', label: 'Days of stock', align: 'right', format: (v) => num(Number(v ?? 0), 1), tone: (v) => (Number(v ?? 0) > 180 ? 'bad' : undefined) },
    { key: 'inventory_value_inr', label: 'Value held', align: 'right', format: (v) => inrShort(Number(v ?? 0)), title: (v) => inrFull(Number(v ?? 0)) },
    { key: 'rule_class', label: 'Movement class', format: label },
    { key: 'reason', label: 'Why' },
    { key: 'gap_value_inr', label: 'Its value', align: 'right', format: (v) => (v === null ? '--' : inrShort(Number(v))), title: (v) => (v === null ? undefined : inrFull(Number(v))) },
  ]

  /** Missing or excess quantity per unit of measure; units are never added together. */
  const gap = (rs: Row[]) => {
    const units = new Map<string, number>()
    for (const r of rs) units.set(String(r.uom), (units.get(String(r.uom)) ?? 0) + Number(r.gap_qty ?? 0))
    return [...units].map(([u, q]) => qty(Math.round(q), u)).join(', ') || 'None'
  }
  const shortRows = [...by('CRITICAL_SHORTAGE'), ...by('UNDERSTOCK')]
  const act = shortRows.filter((r) => !String(r.todo).startsWith('Delivery')).length
  // Short spares first, the soonest to run out on top; then overstock by size; then long-lasting stock.
  const order = ['CRITICAL_SHORTAGE', 'UNDERSTOCK', 'OVERSTOCK', 'DOH_OVER_180']
  const sorted = [...rows].sort(
    (a, b) =>
      order.indexOf(String(a.status)) - order.indexOf(String(b.status)) ||
      (a.status === 'OVERSTOCK' ? Number(b.gap_value_inr) - Number(a.gap_value_inr) : String(a.runs_out ?? '9999').localeCompare(String(b.runs_out ?? '9999'))),
  )

  return (
    <div className="space-y-6">
      <SectionTitle
        title="Stock health"
        sub="Which spares are short, and which are overstocked?"
      />
      <Details>Overstock: available above 1.5× max. Excess: the amount above max, on overstock items only. Understock and critical shortage: below safety stock, split as flagged in the source system. “Lasts until” uses the daily forecast and counts only stock on hand.</Details>

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Critical shortage" value={String(by('CRITICAL_SHORTAGE').length)} unit="materials" sub={`${gap(by('CRITICAL_SHORTAGE'))} short`} title={inrFull(sum(by('CRITICAL_SHORTAGE'), 'gap_value_inr'))} tone="bad" />
        <Tile label="Understock" value={String(by('UNDERSTOCK').length)} unit="materials" sub={`${gap(by('UNDERSTOCK'))} short`} title={inrFull(sum(by('UNDERSTOCK'), 'gap_value_inr'))} tone="warn" />
        <Tile label="Overstock" value={String(by('OVERSTOCK').length)} unit="materials" sub={`${gap(by('OVERSTOCK'))} above maximum`} title={inrFull(sum(by('OVERSTOCK'), 'gap_value_inr'))} tone="warn" />
        <Tile label="Over 180 days of stock" value={String(doh180.length)} unit="materials" sub="Includes the overstocked ones" tone="warn" />
      </div>

      {act > 0 && (
        <p className="text-sm text-bad">
          {act} of {shortRows.length} short spares need action: their order is overdue, arrives too late or does not exist.
        </p>
      )}

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle
            title="Materials by status"
            sub="Short spares come first, with the soonest to run out on top. Select a column heading to sort."
            right={
              <button className="btn" onClick={() => go('pr')}>
                Open purchase advice
              </button>
            }
          />
        </div>
        <DataTable cols={cols} rows={sorted} csvName="stock_status" />
      </Card>

      <Note>Understock and critical shortage: below safety stock, split as flagged in the source system. Overstock: above 1.5× max.</Note>
    </div>
  )
}
