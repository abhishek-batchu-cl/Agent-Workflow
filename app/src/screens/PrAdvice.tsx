import { useMemo, useState } from 'react'
import { useApp } from '../app/state'
import { useTable } from '../data/useTable'
import { applyFilters, sum } from '../data/selectors'
import { Badge, Card, ErrorNote, Note, SectionTitle, Skeleton, Tile, Details } from '../components/ui'
import { DataTable, type Col } from '../components/DataTable'
import { dateStr, downloadCsv, inrFull, inrShort, num, qty } from '../data/format'
import { loadWorkflow, NEXT_STATES, saveWorkflow, stateOf, transition, type PrRecord, type PrState } from '../data/workflow'
import { addDays, loadMrpPrs, saveMrpPrs } from '../data/mrp'
import { comparePriority, cover, priorityOf, type Priority } from '../data/cover'
import { useSupply } from '../data/useSupply'
import type { Row } from '../data/types'
import { label } from '../data/labels'

const ranked = (r: Row) => ({ priority: r.priority as Priority, criticality: String(r.criticality), runsOut: r.runs_out as string | null })

const STATES: PrState[] = ['Suggested', 'Under review', 'Approved', 'Rejected']

export function PrAdvice() {
  const { filters, go } = useApp()
  const t = useTable('insight_pr_advice.json')
  const pipeline = useTable('pipeline_open_pos.json')
  const mats = useTable('materials.json')
  const [mrpPrs, setMrpPrs] = useState(() => loadMrpPrs())
  const [wf, setWf] = useState<Record<string, PrRecord>>(() => loadWorkflow())
  const [comment, setComment] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [stateFilter, setStateFilter] = useState<string>('ALL')
  const supply = useSupply()
  const { inputs, review } = supply

  // A requisition sent from the MRP run replaces the published advice for that material.
  const advice = useMemo(() => {
    if (!t.rows) return []
    const published = new Map(t.rows.map((r) => [String(r.material_id), r]))
    const fromMrp: Row[] = (mats.rows ?? [])
      .filter((m) => String(m.material_id) in mrpPrs)
      .map((m) => {
        const id = String(m.material_id)
        const pr = mrpPrs[id]
        const shutdown = m.shutdown_material_flag_plant === 'Y'
        const base = published.get(id) ?? {
          ...Object.fromEntries((t.meta?.columns ?? []).map((c) => [c, m[c]])),
          lead_time_mean_days: m.planned_delivery_days,
          shutdown_material: shutdown ? 'Y' : 'N',
          pr_type: shutdown ? 'ZSDN' : 'ZSTD',
        }
        return {
          ...base,
          recommended_qty: pr.qty,
          recommended_value_inr: pr.qty * Number(m.unit_cost_inr ?? 0),
          rop_hit_date: null,
          pr_date: pr.prDate,
          action: pr.prDate <= String(t.meta?.asOf) ? 'Raise now' : 'Schedule',
          days_overdue: 0,
          source: 'MRP run',
        }
      })
    const rest = t.rows.filter((r) => !(String(r.material_id) in mrpPrs)).map((r) => ({ ...r, source: 'AI advice' }))
    return applyFilters([...fromMrp, ...rest], filters)
  }, [t.rows, t.meta, mats.rows, mrpPrs, filters])

  /** Order date if 2026 use matches 2025, for a spare whose forecast is far too low. */
  const dateAt2025Use = useMemo(() => {
    const out = new Map<string, string>()
    for (const m of mats.rows ?? []) {
      const id = String(m.material_id)
      if (!review.ids.has(id)) continue
      const aboveRop = Number(m.available_qty ?? 0) + Number(m.on_order_qty ?? 0) - Number(m.reorder_point_qty ?? 0)
      const perDay = (review.used2025.get(id) ?? 0) / 365
      out.set(id, addDays(String(t.meta?.asOf ?? '2025-12-31'), Math.max(0, Math.ceil(aboveRop / perDay))))
    }
    return out
  }, [mats.rows, review, t.meta])

  const pipelineByMat = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of pipeline.rows ?? []) m.set(String(r.material_id), (m.get(String(r.material_id)) ?? 0) + Number(r.open_qty ?? 0))
    return m
  }, [pipeline.rows])

  const rows: Row[] = useMemo(
    () =>
      advice
        .map((r) => {
          const id = String(r.material_id)
          const pipelineQty = pipelineByMat.get(id) ?? 0
          const belowRop = Number(r.available_qty ?? 0) <= Number(r.reorder_point_qty ?? 0)
          const advised = String(r.pr_date)
          const estimate = dateAt2025Use.get(id) ?? advised
          const due = estimate < advised ? estimate : advised
          const daysUntilDue = (Date.parse(due) - Date.parse(String(t.meta?.asOf))) / 86400000
          const input = inputs.get(id)
          return {
            ...r,
            priority: priorityOf(String(r.criticality), daysUntilDue),
            runs_out: input ? cover(input, review.ids.has(id)).runsOut : null,
            workflow_state: stateOf(wf, id),
            pipeline_open_qty: pipelineQty,
            pipeline_covered: belowRop && pipelineQty > 0,
            forecast_review: review.ids.has(String(r.material_id)) ? 'Review: 2026 maintenance plan incomplete' : '',
          }
        })
        .filter((r) => stateFilter === 'ALL' || r.workflow_state === stateFilter)
        .sort((a, b) => comparePriority(ranked(a), ranked(b))),
    [advice, wf, pipelineByMat, stateFilter, review.ids, inputs, dateAt2025Use, t.meta],
  )

  if (t.error ?? mats.error) return <ErrorNote message={String(t.error ?? mats.error)} />
  if (t.loading || !t.rows || !mats.rows || supply.loading) return <Skeleton rows={5} />

  const act = (id: string, to: PrState) => {
    const next = transition(wf, id, to, comment || '(no comment)')
    setWf(next)
    saveWorkflow(next)
    setComment('')
  }

  // Spares with an incomplete maintenance plan: when they would need ordering if 2026 use matches 2025.
  const adviceById = new Map((t.rows ?? []).map((r) => [String(r.material_id), r]))
  const lowForecast: Row[] = applyFilters(
    mats.rows.filter((m) => review.ids.has(String(m.material_id))),
    filters,
  )
    .map((m) => {
      const id = String(m.material_id)
      return {
        material_id: id,
        material_description: m.material_description,
        criticality: m.criticality,
        advised: adviceById.get(id)?.pr_date ?? null,
        at_2025_use: dateAt2025Use.get(id)!,
      }
    })
    .sort((a, b) => a.at_2025_use.localeCompare(b.at_2025_use))
  const missing = lowForecast.filter((r) => r.advised === null).length
  const lowCols: Col[] = [
    { key: 'material_id', label: 'Material' },
    { key: 'material_description', label: 'Description' },
    { key: 'criticality', label: 'Criticality', format: label },
    { key: 'advised', label: 'Advised order date', format: (v) => (v ? dateStr(String(v)) : 'Not in the advice'), tone: (v) => (v ? undefined : 'bad') },
    { key: 'at_2025_use', label: 'Order date at 2025 use', format: (v) => dateStr(String(v)) },
  ]

  const approved = rows.filter((r) => r.workflow_state === 'Approved')

  // What to order, by when and at what cost come first: the table is wider than a laptop screen.
  const cols: Col[] = [
    { key: 'priority', label: 'Priority', tone: (v) => (v === 'High' ? 'bad' : v === 'Medium' ? 'warn' : undefined) },
    { key: 'material_id', label: 'Material' },
    { key: 'material_description', label: 'Description' },
    { key: 'action', label: 'Action', tone: (v) => (String(v) === 'Raise now' ? 'bad' : 'warn') },
    { key: 'pr_date', label: 'Raise PR on' },
    { key: 'recommended_qty', label: 'Recommended qty', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'recommended_value_inr', label: 'Value', align: 'right', format: (v) => inrShort(Number(v ?? 0)), title: (v) => inrFull(Number(v ?? 0)) },
    { key: 'criticality', label: 'Criticality', format: label },
    { key: 'runs_out', label: 'Stock lasts until', format: (v) => (v ? dateStr(String(v)) : 'Beyond 2026') },
    { key: 'workflow_state', label: 'Workflow', tone: (v) => (v === 'Approved' ? 'good' : v === 'Rejected' ? 'bad' : v === 'Under review' ? 'warn' : undefined) },
    { key: 'source', label: 'Source' },
    { key: 'material_type', label: 'Type' },
    { key: 'uom', label: 'UoM' },
    { key: 'available_qty', label: 'Available', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'reorder_point_qty', label: 'ROP', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'max_stock_qty', label: 'Max', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'min_order_qty', label: 'MOQ', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'order_multiple', label: 'Multiple', align: 'right', format: (v) => num(Number(v ?? 0), 0) },
    { key: 'rop_hit_date', label: 'Stock+pipeline hits ROP' },
    { key: 'days_overdue', label: 'Days overdue', align: 'right', format: (v) => num(Number(v ?? 0), 0), tone: (v) => (Number(v ?? 0) > 0 ? 'bad' : undefined) },
    { key: 'lead_time_mean_days', label: 'Lead time (d)', align: 'right', format: (v) => num(Number(v ?? 0), 1) },
    { key: 'shutdown_material', label: 'Shutdown material' },
    { key: 'pr_type', label: 'PR type' },
    { key: 'pipeline_covered', label: 'Open PO already in pipeline', format: (v) => (v ? 'Yes - counted in this advice' : 'No') },
    { key: 'forecast_review', label: 'Forecast review', tone: (v) => (v ? 'warn' : undefined) },
  ]

  const selected = open ? rows.find((r) => String(r.material_id) === open) : null
  const history = open ? (wf[open]?.history ?? []) : []

  return (
    <div className="space-y-6">
      <SectionTitle
        title="Purchase advice"
        sub="What to order, how much, and by when."
        right={<Badge tone="neutral">Approval flow is a preview</Badge>}
      />
      <Details>Active, non-overstock spares. The PR date is when stock plus open orders is projected to reach the reorder point. Quantity tops up to max, respecting minimum order quantity and order multiple.</Details>

      {Object.keys(mrpPrs).length > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
          <span>
            {Object.keys(mrpPrs).length === 1 ? '1 requisition came from the MRP run and is' : `${Object.keys(mrpPrs).length} requisitions came from the MRP run and are`} marked in the Source column.
          </span>
          <button
            className="btn"
            onClick={() => {
              saveMrpPrs({})
              setMrpPrs({})
            }}
          >
            Remove MRP requisitions
          </button>
        </div>
      )}

      {lowForecast.length > 0 && (
        <Card className="p-0">
          <div className="p-4 pb-0">
            <SectionTitle
              title="Check these spares first"
              sub={`The 2026 maintenance plan is incomplete for ${lowForecast.length} spares, so their forecast is far below what was used in 2025.${missing ? ` ${missing} of them ${missing === 1 ? 'is' : 'are'} missing from the advice below.` : ''} The last column estimates the order date if 2026 use matches 2025.`}
              right={
                <button className="btn" onClick={() => go('mrp')}>
                  Plan them in the MRP run
                </button>
              }
            />
          </div>
          <DataTable cols={lowCols} rows={lowForecast} csvName="low_forecast_spares" />
        </Card>
      )}

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Order now" value={String(rows.filter((r) => r.action === 'Raise now').length)} sub={`${rows.filter((r) => r.action === 'Raise now' && r.priority === 'High').length} of them high priority`} tone="bad" />
        <Tile label="Scheduled" value={String(rows.filter((r) => r.action === 'Schedule').length)} sub="PR date ahead" tone="warn" />
        <Tile
          label="Recommended value"
          value={inrShort(sum(rows, 'recommended_value_inr'))}
          title={inrFull(sum(rows, 'recommended_value_inr'))}
          sub="Orders due now and later in the year"
          tone="accent"
        />
        <Tile label="Approved in workflow" value={String(approved.length)} sub="In the approval preview" tone="good" />
      </div>

      <Card>
        <SectionTitle
          title="Workflow"
          sub="Suggested → Under review → Approved or Rejected, with a comment and a full history. Stored in this browser's local storage."
          right={
            <div className="flex items-center gap-2">
              <select className="ctl" aria-label="Filter by workflow state" value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
                <option value="ALL">All states</option>
                {STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <button
                className="btn btn-primary"
                disabled={approved.length === 0}
                onClick={() =>
                  downloadCsv(
                    'approved_requisitions',
                    ['Material', 'Description', 'UoM', 'Recommended qty', 'Value INR', 'PR date', 'PR type', 'Action'],
                    approved.map((r) => [r.material_id, r.material_description, r.uom, r.recommended_qty, r.recommended_value_inr, r.pr_date, r.pr_type, r.action]),
                  )
                }
              >
                Export approved as CSV
              </button>
            </div>
          }
        />
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1 grow min-w-[12rem]">
            <label className="text-xs text-muted" htmlFor="wf-item">
              Requisition item
            </label>
            <select id="wf-item" className="ctl w-full" value={open ?? ''} onChange={(e) => setOpen(e.target.value || null)}>
              <option value="">Choose a material</option>
              {rows.map((r) => (
                <option key={String(r.material_id)} value={String(r.material_id)}>
                  {String(r.material_id)} - {String(r.material_description)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1 grow min-w-[14rem]">
            <label className="text-xs text-muted" htmlFor="wf-comment">
              Comment
            </label>
            <input id="wf-comment" className="ctl w-full" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Why this decision" />
          </div>
          {selected &&
            NEXT_STATES[selected.workflow_state as PrState].map((s) => (
              <button key={s} className={`btn ${s === 'Approved' ? 'btn-primary' : ''}`} onClick={() => act(String(selected.material_id), s)}>
                Move to {s}
              </button>
            ))}
        </div>

        {selected && (
          <div className="mt-4 text-sm">
            <p className="text-muted">
              Current state: <Badge tone={selected.workflow_state === 'Approved' ? 'good' : 'warn'}>{String(selected.workflow_state)}</Badge>
            </p>
            {history.length === 0 ? (
              <Note>No history yet for this item.</Note>
            ) : (
              <ul className="mt-2 space-y-1">
                {history.map((h, i) => (
                  <li key={i} className="text-xs text-muted">
                    <span className="num">{new Date(h.at).toLocaleString('en-IN')}</span> · {h.from} → {h.to} · {h.comment}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <Note>The approval flow is a preview and is kept in this browser.</Note>
      </Card>

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle title="Advice detail" sub="Most urgent first. High: due within 30 days and vital or essential. Medium: due within 30 days and desirable. Low: due later. Within each, the spare that runs out soonest comes first." />
        </div>
        <DataTable cols={cols} rows={rows} csvName="pr_advice" pageSize={20} onRowClick={(r) => setOpen(String(r.material_id))} />
      </Card>
    </div>
  )
}
