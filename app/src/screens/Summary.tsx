import type { ReactNode } from 'react'
import { useApp } from '../app/state'
import { useDoc, useTable } from '../data/useTable'
import { inTotals, qtyByUnit, sum } from '../data/selectors'
import { Card, ErrorNote, SectionTitle, Skeleton, Tile } from '../components/ui'
import { inrFull, inrShort, pct } from '../data/format'
import type { Row } from '../data/types'
import { navLabel } from './registry'

interface OppSummary {
  opportunity_value_inr: number
  required_reduction_inr: number
  working_capital_released_inr: Record<string, number>
}
interface SaveSummary {
  advised_value_inr: number
}
interface Backtest {
  overall: Record<string, { wape: number }>
  final_overall: { wape: number }
}
interface PocDoc {
  poc_items: { item: string; predicted_vs_actual_pct?: number }[]
  label_scores: Record<string, { found: number; label_count: number }>
}

function Step({ step, question, children, links }: { step: string; question: string; children: ReactNode; links: string[] }) {
  const { go } = useApp()
  return (
    <Card className="flex flex-col gap-2">
      <span className="text-xs font-semibold text-accent uppercase tracking-wide">{step}</span>
      <h3 className="text-base font-semibold text-fg">{question}</h3>
      <div className="text-sm text-muted space-y-1 flex-1">{children}</div>
      <div className="flex flex-wrap gap-2 pt-1 no-print">
        {links.map((id) => (
          <button key={id} className="btn" onClick={() => go(id)}>
            {navLabel(id)}
          </button>
        ))}
      </div>
    </Card>
  )
}

const B = ({ children }: { children: ReactNode }) => <span className="num font-semibold text-fg">{children}</span>

export function Summary() {
  const mats = useTable('materials.json')
  const opp = useTable('insight_opportunity.json')
  const sav = useTable('insight_savings.json')
  const status = useTable('insight_stock_status.json')
  const advice = useTable('insight_pr_advice.json')
  const alerts = useTable('insight_alerts.json')
  const bt = useDoc<Backtest>('forecast_backtest.json')
  const poc = useDoc<PocDoc>('insight_poc.json')

  const err = mats.error ?? opp.error ?? sav.error ?? status.error ?? advice.error ?? alerts.error ?? bt.error ?? poc.error
  if (err) return <ErrorNote message={err} />
  if (!mats.rows || !opp.meta || !sav.meta || !status.rows || !advice.rows || !alerts.rows || !bt.data || !poc.data) {
    return (
      <div className="space-y-6">
        <SectionTitle title="Executive summary" />
        <Skeleton rows={4} />
      </div>
    )
  }

  const stocked = inTotals(mats.rows)
  const value = sum(stocked, 'inventory_value_inr')
  const o = opp.meta.summary as OppSummary
  const s = sav.meta.summary as SaveSummary
  const counts = (status.meta?.counts ?? {}) as Record<string, number>
  const stockOf = (r: Row) => Number(r.available_qty ?? 0)
  const idleSpares = stocked.filter((r) => ['SM', 'NM', 'OBSOLETE'].includes(String(r.rule_class)))
  const oppCategory = new Map((opp.rows ?? []).map((r) => [String(r.material_id), r.category]))
  const reducible = stocked.filter((r) => oppCategory.has(String(r.material_id)))
  // Overstocked spares can shed the excess; idle spares can shed all of their stock.
  const reducibleQty = (r: Row) => (oppCategory.get(String(r.material_id)) === 'EXCESS' ? Number(r.excess_qty ?? 0) : stockOf(r))
  const dueNow = advice.rows.filter((r) => r.action === 'Raise now').length
  const modelErr = bt.data.final_overall.wape * 100
  const simpleErr = (bt.data.overall.naive?.wape ?? 0) * 100
  const invAcc = poc.data.poc_items.find((i) => i.predicted_vs_actual_pct !== undefined)?.predicted_vs_actual_pct
  const idleLabels = ['3_SM', '3_NM', '3_OBSOLETE'].map((k) => poc.data!.label_scores[k]).filter(Boolean)
  const found = idleLabels.reduce((a, l) => a + l.found, 0)
  const labelled = idleLabels.reduce((a, l) => a + l.label_count, 0)
  const wc = o.working_capital_released_inr

  return (
    <div className="space-y-6">
      <SectionTitle title="Executive summary" sub="AI-based inventory control for stores and spares: see the stock, predict the need, advise the order, size the saving." />

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Inventory analysed" value={String(stocked.length)} unit="spares" title={inrFull(value)} sub={`${qtyByUnit(stocked, stockOf)} in stock`} />
        <Tile
          label="Reduction opportunity"
          value={String(reducible.length)}
          unit="spares"
          title={inrFull(o.opportunity_value_inr)}
          sub={`${qtyByUnit(reducible, reducibleQty)} could be reduced`}
          tone="good"
        />
        <Tile label="Demand forecast error" value={pct(modelErr)} sub={`${pct(simpleErr)} with a simple estimate`} tone="good" />
        <Tile
          label="Purchases advised"
          value={String(advice.rows.length)}
          unit="spares"
          title={inrFull(s.advised_value_inr)}
          sub={`${qtyByUnit(advice.rows, (r) => Number(r.recommended_qty ?? 0))} to order`}
          tone="accent"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Step step="1 · See" question="Where does the inventory stand?" links={['overview', 'stock-status', 'idle']}>
          <p>
            <B>{status.rows.length}</B> of {stocked.length} spares need attention: {counts.UNDERSTOCK ?? 0} understocked, {counts.CRITICAL_SHORTAGE ?? 0}{' '}
            critical, {counts.OVERSTOCK ?? 0} overstocked, {counts.DOH_OVER_180 ?? 0} above 180 days of stock.
          </p>
          <p>
            <B>{idleSpares.length}</B> spares are slow-moving, non-moving or obsolete, holding <B>{qtyByUnit(idleSpares, stockOf)}</B>.
          </p>
        </Step>

        <Step step="2 · Predict" question="What will the plant need?" links={['forecast', 'requirements', 'inventory-forecast']}>
          <p>Daily demand for the next 12 months, with shutdowns, maintenance and seasonality built in.</p>
          <p>
            Forecast error <B>{pct(modelErr)}</B> against <B>{pct(simpleErr)}</B> for a simple estimate, tested on a full unseen year.
          </p>
        </Step>

        <Step step="3 · Act" question="What should be ordered, and when?" links={['pr', 'criticality', 'alerts']}>
          <p>
            <B>{advice.rows.length}</B> purchase recommendations with date and quantity, <B>{dueNow}</B> due now.
          </p>
          <p>
            <B>{alerts.rows.length}</B> alerts, each with an owner and an action.
          </p>
        </Step>

        <Step step="4 · Save" question="What is it worth?" links={['value', 'budget', 'kpis']}>
          <p>
            Working capital release: <B>{inrShort(wc['3m'])}</B> in 3 months, <B>{inrShort(wc['6m'])}</B> in 6, <B>{inrShort(wc['12m'])}</B> in 12.
          </p>
          <p>
            Meeting the scope’s target needs a cut of <B>{inrShort(o.required_reduction_inr)}</B>. Excess and idle stock holds <B>{inrShort(o.opportunity_value_inr)}</B>.
          </p>
        </Step>
      </div>

      <Card>
        <SectionTitle title="Accuracy" />
        <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
          <Tile label="Inventory value forecast" value={invAcc === undefined ? '--' : pct(invAcc)} sub="Oct-Dec 2025 test · target 90%" tone={(invAcc ?? 0) >= 90 ? 'good' : 'warn'} />
          <Tile label="Slow, non-moving and obsolete" value={`${found} of ${labelled}`} sub="Known cases identified" tone="good" />
          <Tile label="Demand forecast" value={pct(100 - modelErr)} sub="Daily level, full-year test" />
        </div>
      </Card>
    </div>
  )
}
