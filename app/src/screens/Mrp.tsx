import { useMemo, useState } from 'react'
import { useApp } from '../app/state'
import { useTable } from '../data/useTable'
import { applyFilters, inTotals } from '../data/selectors'
import { Badge, Card, Details, Empty, ErrorNote, Note, SectionTitle, Skeleton, Tile } from '../components/ui'
import { Chart } from '../components/Chart'
import { DataTable, type Col } from '../components/DataTable'
import { dateStr, inrFull, inrShort, qty } from '../data/format'
import {
  checkParams,
  loadMrpParams,
  loadMrpPrs,
  runMrp,
  saveMrpParams,
  saveMrpPrs,
  type DemandBasis,
  type LotRule,
  type MrpParams,
  type MrpResult,
  type MrpType,
} from '../data/mrp'
import { useSupply } from '../data/useSupply'
import { loadWorkflow, saveWorkflow, stateOf, transition } from '../data/workflow'
import type { Row } from '../data/types'

const TYPES: Record<MrpType, string> = {
  VB: 'Reorder point (SAP type VB)',
  PD: 'Planned demand (SAP type PD)',
  ND: 'No planning (SAP type ND)',
}
const TYPE_HELP: Record<MrpType, string> = {
  VB: 'Orders when stock plus open orders falls to the reorder point.',
  PD: 'Uses the demand forecast and orders so stock arrives before it falls below safety stock.',
  ND: 'MRP skips this material. Nothing is ordered.',
}
const LOTS: Record<LotRule, string> = {
  MAX: 'Fill to maximum stock',
  MONTH: "One month's need",
  FIXED: 'Fixed quantity',
}

const DEMAND: Record<DemandBasis, string> = {
  FORECAST: '2026 forecast',
  LAST_YEAR: 'Average use in 2025',
}

type NumberField = Exclude<keyof MrpParams, 'mrpType' | 'lotRule' | 'demandBasis'>

const n = (v: unknown) => Number(v ?? 0) || 0

export function Mrp() {
  const { filters, go } = useApp()
  const mats = useTable('materials.json')
  const eligible = useTable('insight_mrp_eligibility.json')
  const review = useTable('insight_rop_review.json')
  const supply = useSupply()
  const { inputs, review: low } = supply

  const [edited, setEdited] = useState<Record<string, MrpParams>>(() => loadMrpParams())
  const [picked, setPicked] = useState<string | null>(null)
  const [results, setResults] = useState<Record<string, MrpResult> | null>(null)
  const [stale, setStale] = useState(false)

  const asOf = mats.meta?.asOf ?? ''
  const rows = useMemo(() => (mats.rows ? applyFilters(inTotals(mats.rows), filters) : []), [mats.rows, filters])

  const defaults = useMemo(() => {
    const ok = new Set((eligible.rows ?? []).filter((r) => r.mrp_recommendation === 'MRP Eligible').map((r) => String(r.material_id)))
    return new Map(
      (mats.rows ?? []).map((r) => {
        const p: MrpParams = {
          mrpType: ok.has(String(r.material_id)) ? 'VB' : 'ND',
          reorderPoint: n(r.reorder_point_qty),
          safetyStock: n(r.safety_stock_qty),
          maxStock: n(r.max_stock_qty),
          lotRule: 'MAX',
          // The 2026 forecast of these spares leaves out most of their maintenance demand.
          demandBasis: low.ids.has(String(r.material_id)) ? 'LAST_YEAR' : 'FORECAST',
          fixedQty: n(r.min_order_qty),
          minOrderQty: n(r.min_order_qty),
          orderMultiple: n(r.order_multiple) || 1,
          leadTimeDays: n(r.planned_delivery_days),
        }
        return [String(r.material_id), p]
      }),
    )
  }, [mats.rows, eligible.rows, low.ids])

  const error = mats.error ?? eligible.error ?? review.error ?? supply.error
  if (error) return <ErrorNote message={error} />
  if (!mats.rows || !eligible.rows || !review.rows || supply.loading) return <Skeleton rows={5} />

  const paramsOf = (id: string): MrpParams => ({ ...defaults.get(id)!, ...edited[id] })
  const material = rows.find((r) => String(r.material_id) === picked) ?? rows[0]
  if (!material) return <Empty title="No materials match the filters" hint="Reset the filters to plan a material." />

  const id = String(material.material_id)
  const uom = String(material.uom ?? '')
  const params = paramsOf(id)
  const input = inputs.get(id)!
  const problems = checkParams(params)
  const suggestion = review.rows.find((r) => String(r.material_id) === id)
  const result = results?.[id] ?? null

  const store = (next: Record<string, MrpParams>) => {
    setEdited(next)
    saveMrpParams(next)
    setStale(true)
  }
  const change = (patch: Partial<MrpParams>) => {
    const next = { ...params, ...patch }
    if (next.mrpType === 'VB' && next.lotRule === 'MONTH') next.lotRule = 'MAX'
    store({ ...edited, [id]: next })
  }
  const restore = () => {
    const next = { ...edited }
    delete next[id]
    store(next)
  }
  const applySuggested = () => {
    const rop = Math.ceil(n(suggestion?.suggested_rop))
    change({
      reorderPoint: rop,
      safetyStock: Math.ceil(n(suggestion?.suggested_safety_stock)),
      // Keep the same distance between reorder point and maximum, so order sizes stay comparable.
      maxStock: rop + Math.ceil(n(material.max_stock_qty) - n(material.reorder_point_qty)),
      leadTimeDays: Math.ceil(n(suggestion?.lead_time_mean_days)),
    })
  }

  const run = () => {
    const out: Record<string, MrpResult> = {}
    for (const [mid, inp] of inputs) {
      const p = paramsOf(mid)
      if (checkParams(p).length === 0) out[mid] = runMrp(inp, p)
    }
    setResults(out)
    setStale(false)
  }

  const listRows: Row[] = results
    ? rows
        .filter((r) => results[String(r.material_id)]?.prs.length)
        .map((r) => {
          const mid = String(r.material_id)
          const next = results[mid].prs[0]
          return {
            material_id: mid,
            material_description: r.material_description,
            uom: r.uom,
            method: paramsOf(mid).mrpType,
            action: next.prDate <= asOf ? 'Raise now' : 'Schedule',
            pr_date: next.prDate,
            delivery_date: next.deliveryDate,
            qty: next.qty,
            value_inr: next.qty * n(r.unit_cost_inr),
            pr_count: results[mid].prs.length,
            short_days: results[mid].shortDays,
            demand: DEMAND[paramsOf(mid).demandBasis],
            edited: mid in edited ? 'Yes' : 'No',
          }
        })
        .sort((a, b) => a.pr_date.localeCompare(b.pr_date))
    : []

  /** Hand the next requisition of each material to Purchase advice, where it is reviewed and approved. */
  const send = (ids: string[]) => {
    if (!results) return
    const sent = loadMrpPrs()
    let wf = loadWorkflow()
    for (const mid of ids) {
      const next = results[mid].prs[0]
      sent[mid] = { qty: next.qty, prDate: next.prDate, deliveryDate: next.deliveryDate }
      // An earlier decision was about a different quantity or date, so the item starts again.
      if (stateOf(wf, mid) !== 'Suggested') wf = transition(wf, mid, 'Suggested', 'Replaced by a new MRP run')
    }
    saveMrpPrs(sent)
    saveWorkflow(wf)
    go('pr')
  }

  const field = (key: NumberField, text: string, hint: string) => (
    <div className="flex flex-col gap-1">
      <label className="text-xs text-muted" htmlFor={`mrp-${key}`}>
        {text}
      </label>
      <input
        id={`mrp-${key}`}
        type="number"
        min={0}
        step="any"
        className="ctl w-full num"
        disabled={params.mrpType === 'ND'}
        value={Number.isFinite(params[key]) ? params[key] : ''}
        onChange={(e) => change({ [key]: e.target.value === '' ? NaN : Number(e.target.value) })}
      />
      <span className="text-xs text-faint">{hint}</span>
    </div>
  )

  const listCols: Col[] = [
    { key: 'material_id', label: 'Material' },
    { key: 'material_description', label: 'Description' },
    { key: 'method', label: 'MRP type' },
    { key: 'action', label: 'Action', tone: (v) => (v === 'Raise now' ? 'bad' : 'warn') },
    { key: 'pr_date', label: 'Raise PR on', format: (v) => dateStr(String(v)) },
    { key: 'delivery_date', label: 'Arrives', format: (v) => dateStr(String(v)) },
    { key: 'qty', label: 'Order quantity', align: 'right', format: (v, r) => qty(n(v), String(r.uom ?? '')) },
    { key: 'value_inr', label: 'Value', align: 'right', format: (v) => inrShort(n(v)), title: (v) => inrFull(n(v)) },
    { key: 'pr_count', label: 'PRs in 2026', align: 'right' },
    { key: 'short_days', label: 'Days short in 2026', align: 'right', tone: (v) => (n(v) > 0 ? 'bad' : undefined) },
    { key: 'demand', label: 'Demand used' },
    { key: 'edited', label: 'Parameters changed' },
  ]

  const prCols: Col[] = [
    { key: 'prDate', label: 'Raise PR on', format: (v) => dateStr(String(v)) },
    { key: 'deliveryDate', label: 'Arrives', format: (v) => dateStr(String(v)) },
    { key: 'qty', label: 'Order quantity', align: 'right', format: (v) => qty(n(v), uom) },
    { key: 'value', label: 'Value', align: 'right', format: (v) => inrShort(n(v)), title: (v) => inrFull(n(v)) },
    { key: 'late', label: 'Timing', format: (v) => (v ? 'Late: needed sooner than the lead time allows' : 'On time'), tone: (v) => (v ? 'bad' : 'good') },
  ]

  const dueNow = listRows.filter((r) => r.action === 'Raise now').length
  const short = listRows.filter((r) => n(r.short_days) > 0).length

  return (
    <div className="space-y-6">
      <SectionTitle
        title="MRP run"
        sub="Set the planning parameters, run MRP, and send the proposed requisitions to Purchase advice for approval."
        right={<Badge tone="neutral">Simulation, not connected to SAP</Badge>}
      />
      <Details>
        <p>MRP (material requirements planning) compares stock and open orders with need, then proposes what to order, how much and when.</p>
        <p>The run repeats the check for every day of the 2026 demand forecast, so it also shows orders that fall due later. A single SAP run with a reorder point proposes only what is due that day.</p>
        <p>Open orders past their promised date are assumed to arrive on the first day. Maximum stock, minimum order and order multiple set the quantity.</p>
      </Details>

      <Card>
        <SectionTitle
          title="1. Set the parameters"
          sub="Values start from the current plant settings. Changes are kept in this browser."
          right={id in edited ? <Badge tone="warn">Changed</Badge> : undefined}
        />
        <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted" htmlFor="mrp-material">
              Material
            </label>
            <select id="mrp-material" className="ctl w-full" value={id} onChange={(e) => setPicked(e.target.value)}>
              {rows.map((r) => (
                <option key={String(r.material_id)} value={String(r.material_id)}>
                  {String(r.material_id)} - {String(r.material_description)}
                </option>
              ))}
            </select>
            <span className="text-xs text-faint">
              In stock {qty(input.available, uom)} · on order {qty(input.receipts.reduce((a, r) => a + r.qty, 0), uom)}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted" htmlFor="mrp-type">
              Planning method
            </label>
            <select id="mrp-type" className="ctl w-full" value={params.mrpType} onChange={(e) => change({ mrpType: e.target.value as MrpType })}>
              {(Object.keys(TYPES) as MrpType[]).map((t) => (
                <option key={t} value={t}>
                  {TYPES[t]}
                </option>
              ))}
            </select>
            <span className="text-xs text-faint">{TYPE_HELP[params.mrpType]}</span>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted" htmlFor="mrp-lot">
              Order size rule
            </label>
            <select
              id="mrp-lot"
              className="ctl w-full"
              disabled={params.mrpType === 'ND'}
              value={params.lotRule}
              onChange={(e) => change({ lotRule: e.target.value as LotRule })}
            >
              {(Object.keys(LOTS) as LotRule[])
                .filter((l) => l !== 'MONTH' || params.mrpType === 'PD')
                .map((l) => (
                  <option key={l} value={l}>
                    {LOTS[l]}
                  </option>
                ))}
            </select>
            <span className="text-xs text-faint">How much each order brings in.</span>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted" htmlFor="mrp-demand">
              Demand used
            </label>
            <select id="mrp-demand" className="ctl w-full" value={params.demandBasis} onChange={(e) => change({ demandBasis: e.target.value as DemandBasis })}>
              {(Object.keys(DEMAND) as DemandBasis[]).map((d) => (
                <option key={d} value={d}>
                  {DEMAND[d]}
                </option>
              ))}
            </select>
            <span className="text-xs text-faint">
              {low.ids.has(id) ? 'The 2026 forecast for this spare is far too low, so 2025 use is the starting choice.' : 'What the plan expects to be used each day.'}
            </span>
          </div>
          {params.mrpType !== 'PD' && field('reorderPoint', `Reorder point (${uom})`, 'Order when stock plus open orders falls to this level.')}
          {field('safetyStock', `Safety stock (${uom})`, params.mrpType === 'PD' ? 'Stock should not fall below this buffer.' : 'Shown on the chart. The reorder point already includes it.')}
          {params.lotRule === 'MAX' && field('maxStock', `Maximum stock (${uom})`, 'Each order tops up to this level.')}
          {params.lotRule === 'FIXED' && field('fixedQty', `Fixed order quantity (${uom})`, 'Every order is a multiple of this quantity.')}
          {field('leadTimeDays', 'Lead time (days)', 'From raising the PR to receiving the goods.')}
          {field('minOrderQty', `Minimum order (${uom})`, 'The supplier accepts no less than this.')}
          {field('orderMultiple', `Order multiple (${uom})`, 'Quantities round up to this pack size.')}
        </div>
        {problems.map((p) => (
          <p key={p} role="alert" className="text-sm text-bad mt-3">
            {p}
          </p>
        ))}
        <div className="flex flex-wrap gap-2 mt-4">
          <button className="btn btn-primary" disabled={problems.length > 0} onClick={run}>
            Run MRP
          </button>
          <button className="btn" disabled={!suggestion || params.mrpType === 'ND'} onClick={applySuggested}>
            Use AI-suggested levels
          </button>
          <button className="btn" disabled={!(id in edited)} onClick={restore}>
            Restore plant settings
          </button>
        </div>
        {results && stale && <p className="text-sm text-warn mt-3">Parameters changed since the last run. Run MRP again to update the results.</p>}
      </Card>

      {!results ? (
        <Empty title="No results yet" hint="Run MRP to plan every material with its current parameters." />
      ) : (
        <>
          <Card>
            <SectionTitle
              title={`2. Result for ${id}`}
              sub={String(material.material_description)}
              right={
                <button className="btn btn-primary" disabled={stale || !result?.prs.length} onClick={() => send([id])}>
                  Send next PR to Purchase advice
                </button>
              }
            />
            {!result ? (
              <Note>This material was not planned. Correct its parameters and run MRP again.</Note>
            ) : (
              <>
                <p className="text-sm text-muted mb-3">
                  {result.prs.length === 0
                    ? params.mrpType === 'ND'
                      ? 'This material is set to no planning, so MRP proposes nothing.'
                      : 'No requisition is needed in 2026.'
                    : `Next requisition: ${qty(result.prs[0].qty, uom)} on ${dateStr(result.prs[0].prDate)}, arriving ${dateStr(result.prs[0].deliveryDate)}.`}{' '}
                  {result.firstShort && (
                    <span className="text-bad">
                      Stock runs out on {dateStr(result.firstShort)}, with {result.shortDays} days short in 2026.
                    </span>
                  )}
                </p>
                <Chart
                  ariaLabel={`Projected stock for ${id}`}
                  height={300}
                  option={{
                    tooltip: { trigger: 'axis', valueFormatter: (v: number) => qty(Math.round(v), uom) },
                    legend: { top: 0 },
                    xAxis: { type: 'category', data: result.days.map((d) => d.ds) },
                    yAxis: { type: 'value', name: uom },
                    series: [
                      { name: 'Projected stock', type: 'line', showSymbol: false, data: result.days.map((d) => d.stock) },
                      ...(params.mrpType === 'VB'
                        ? [{ name: 'Reorder point', type: 'line', showSymbol: false, lineStyle: { type: 'dashed' }, data: result.days.map(() => params.reorderPoint) }]
                        : []),
                      { name: 'Safety stock', type: 'line', showSymbol: false, lineStyle: { type: 'dotted' }, data: result.days.map(() => params.safetyStock) },
                    ],
                  }}
                />
                {params.mrpType === 'VB' && <Note>The reorder point is compared with stock plus open orders, so projected stock alone can sit below it.</Note>}
                {result.prs.length > 0 && (
                  <DataTable
                    cols={prCols}
                    rows={result.prs.map((p) => ({ ...p, value: p.qty * n(material.unit_cost_inr) }))}
                    csvName={`mrp_${id}`}
                    pageSize={12}
                  />
                )}
              </>
            )}
          </Card>

          <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
            <Tile label="Materials to order" value={String(listRows.length)} sub="At least one requisition in 2026" />
            <Tile label="Raise now" value={String(dueNow)} sub="Due on the run date" tone="bad" />
            <Tile label="Run short" value={String(short)} sub="Stock runs out even with these orders" tone="warn" />
          </div>

          <Card className="p-0">
            <div className="p-4 pb-0">
              <SectionTitle
                title="3. All materials"
                sub="The next requisition for each material. Select a row to see its result above."
                right={
                  <button className="btn btn-primary" disabled={stale || dueNow === 0} onClick={() => send(listRows.filter((r) => r.action === 'Raise now').map((r) => String(r.material_id)))}>
                    Send all due now to Purchase advice
                  </button>
                }
              />
            </div>
            <DataTable cols={listCols} rows={listRows} csvName="mrp_run" pageSize={15} onRowClick={(r) => setPicked(String(r.material_id))} />
          </Card>
        </>
      )}
    </div>
  )
}
