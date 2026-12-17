// Plain-language explanation of every page. The wording is fixed; every figure is calculated
// from the same published files the page uses, and follows the filters where the page does.
import { dateStr, fiscalYear, inrShort, num, pct, qty } from './format'
import { label } from './labels'
import { groupCount, groupSum, inTotals, sum } from './selectors'
import type { Row } from './types'

export interface Explanation {
  /** What the data says right now. */
  says: string[]
  /** How the figures are worked out. */
  how: string
  /** What the reader should do, or be careful about. */
  next: string
}

export interface ExplainData {
  /** Rows of a table file, filtered like the page. */
  rows: (file: string) => Row[]
  /** The whole document, unfiltered. */
  doc: <T>(file: string) => T
}

export interface Explainer {
  tables?: string[]
  docs?: string[]
  build: (d: ExplainData) => Explanation
}

const n = (v: unknown) => Number(v ?? 0) || 0
const s = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`
const top = <T extends { value: number }>(xs: T[]): T | undefined => [...xs].sort((a, b) => b.value - a.value)[0]
const biggest = (rows: Row[], col: string): Row | undefined => [...rows].sort((a, b) => n(b[col]) - n(a[col]))[0]
const name = (r: Row) => `${String(r.material_description)} (${String(r.material_id)})`

function byUnit(rows: Row[], col: string): string {
  const m = new Map<string, number>()
  for (const r of rows) m.set(String(r.uom), (m.get(String(r.uom)) ?? 0) + n(r[col]))
  return [...m.entries()].map(([u, v]) => qty(Math.round(v), u)).join(', ') || 'none'
}

interface Backtest {
  overall: Record<string, { wape: number }>
  final_overall: { wape: number }
  final_by_type: Record<string, { wape: number }>
}
interface Caveats {
  findings: { series: { material_id: string; review_flag: string }[] }[]
}
interface Opportunity {
  summary: { opportunity_value_inr: number; required_reduction_inr: number; working_capital_released_inr: Record<string, number> }
}

export const EXPLAINERS: Record<string, Explainer> = {
  summary: {
    tables: ['materials.json', 'insight_stock_status.json', 'insight_pr_advice.json'],
    docs: ['forecast_backtest.json'],
    build: (d) => {
      const stocked = inTotals(d.rows('materials.json'))
      const advice = d.rows('insight_pr_advice.json')
      const bt = d.doc<Backtest>('forecast_backtest.json')
      return {
        says: [
          `${d.rows('insight_stock_status.json').length} of ${stocked.length} spares need attention because they are short, overstocked or hold more than 180 days of stock.`,
          `${s(advice.length, 'purchase')} advised, ${advice.filter((r) => r.action === 'Raise now').length} of them due now.`,
          `The demand forecast was off by ${pct(bt.final_overall.wape * 100)} in a full-year test, against ${pct(bt.overall.naive.wape * 100)} for a simple estimate.`,
        ],
        how: 'Stock is compared with each spare’s safety, reorder and maximum levels. Forecast error is the total of all daily misses divided by total actual demand.',
        next: 'Start with the purchases due now, then review the overstocked and idle spares.',
      }
    },
  },
  overview: {
    tables: ['materials.json'],
    build: (d) => {
      const rows = inTotals(d.rows('materials.json'))
      const value = sum(rows, 'inventory_value_inr')
      const group = top(groupCount(rows, 'material_group'))
      const idle = rows.filter((r) => ['SM', 'NM', 'OBSOLETE'].includes(String(r.rule_class))).length
      const used = rows.reduce((a, r) => a + n(r.t12m_net_qty_calc) * n(r.unit_cost_inr), 0)
      return {
        says: [
          `${s(rows.length, 'spare')} ${rows.length === 1 ? 'is' : 'are'} in stock: ${byUnit(rows, 'available_qty')}.`,
          `${rows.length - idle} of them are in use and ${idle} have not been used for more than 90 days.`,
          group ? `${label(group.key)} is the largest group, with ${s(group.value, 'spare')}.` : 'No stock matches the filters.',
          used ? `At last year’s pace of use, the stock would last about ${num((value / used) * 365, 0)} days.` : 'Nothing was used in the last 12 months, so days of stock cannot be calculated.',
        ],
        how: 'Days of stock is inventory value divided by the last 12 months of consumption value, times 365.',
        next: 'A high number of days means money tied up. Open Stock health to see which spares cause it.',
      }
    },
  },
  visibility: {
    tables: ['stock_wh.json', 'pipeline_open_pos.json'],
    build: (d) => {
      const wh = d.rows('stock_wh.json')
      const po = d.rows('pipeline_open_pos.json')
      const big = top(groupCount(wh, 'warehouse'))
      const idle = wh.filter((r) => ['SM', 'NM', 'OBSOLETE'].includes(String(r.rule_class))).length
      const late = po.filter((r) => r.overdue_vs_asof === true).length
      return {
        says: [
          big ? `${big.key} holds the most spares, ${big.value} of ${wh.length}.` : 'No stock matches the filters.',
          `${s(idle, 'spare')} ${idle === 1 ? 'has' : 'have'} not been used for more than 90 days.`,
          `${s(po.length, 'open order')} will bring in ${byUnit(po, 'open_qty')}.`,
          `${s(late, 'open order')} ${late === 1 ? 'is' : 'are'} past the promised delivery date.`,
        ],
        how: 'Available, reserved, blocked and on-order quantities come straight from the stock records. Different units are never added together.',
        next: 'Chase the late orders first, because planning counts on them arriving.',
      }
    },
  },
  'stock-status': {
    tables: ['insight_stock_status.json'],
    build: (d) => {
      const rows = d.rows('insight_stock_status.json')
      const of = (k: string) => rows.filter((r) => r.status === k)
      const excess = (r: Row) => n(r.available_qty) - n(r.max_stock_qty)
      const over = of('OVERSTOCK').sort((a, b) => excess(b) - excess(a))[0]
      const short = of('UNDERSTOCK').length + of('CRITICAL_SHORTAGE').length
      return {
        says: [
          `${s(short, 'spare')} ${short === 1 ? 'is' : 'are'} below safety stock, ${of('CRITICAL_SHORTAGE').length} flagged as a critical shortage.`,
          `${s(of('OVERSTOCK').length, 'spare')} ${of('OVERSTOCK').length === 1 ? 'is' : 'are'} overstocked.`,
          over ? `The largest overstock is ${name(over)}, ${qty(Math.round(excess(over)), String(over.uom))} above its maximum.` : 'No overstock matches the filters.',
        ],
        how: 'A spare is short when available stock is below its safety stock, and overstocked when it is above 1.5 times its maximum.',
        next: 'Follow the “What to do” column: chase late orders first, then expedite deliveries that arrive too late. Hold new orders for the overstocked spares.',
      }
    },
  },
  idle: {
    tables: ['materials.json', 'insight_predicted_sm_nm.json'],
    build: (d) => {
      const rows = inTotals(d.rows('materials.json'))
      const idle = rows.filter((r) => ['SM', 'NM', 'OBSOLETE'].includes(String(r.rule_class)))
      const total = sum(rows, 'inventory_value_inr')
      const predicted = d.rows('insight_predicted_sm_nm.json')
      const spares = (falling: boolean) => new Set(predicted.filter((r) => (r.predicted_class === 'DEMAND_FALLING') === falling).map((r) => r.material_id)).size
      const big = biggest(idle, 'inventory_value_inr')
      return {
        says: [
          `${s(idle.length, 'spare')} have not been used for more than 90 days. They hold ${pct(total ? (sum(idle, 'inventory_value_inr') / total) * 100 : 0)} of inventory value.`,
          big ? `The largest is ${name(big)}, unused for ${num(n(big.idle_days), 0)} days.` : 'No idle stock matches the filters.',
          `${s(spares(false), 'active spare')} ${spares(false) === 1 ? 'is' : 'are'} predicted to go idle within a year. ${spares(true)} more ${spares(true) === 1 ? 'is' : 'are'} still used, but demand is falling.`,
        ],
        how: 'Idle time is counted from the last issue: slow-moving after 90 days, non-moving after 180, obsolete after 365.',
        next: 'Look for another use or disposal for idle spares. In the 12-month test the prediction missed most spares that later went idle, so do not treat the list as complete.',
      }
    },
  },
  'mtd-ytd': {
    tables: ['consumption_daily.json', 'materials.json'],
    docs: ['manifest.json'],
    build: (d) => {
      const asOf = d.doc<{ asOfDate: string }>('manifest.json').asOfDate
      const fy = fiscalYear(asOf)
      const ids = new Set(d.rows('materials.json').map((r) => r.material_id))
      const rows = d.rows('consumption_daily.json').filter((r) => ids.has(r.material_id) && String(r.posting_date) <= asOf)
      const month = rows.filter((r) => String(r.posting_date).startsWith(asOf.slice(0, 7)))
      const year = rows.filter((r) => String(r.posting_date) >= `${fy.slice(2, 6)}-04-01`)
      return {
        says: [`This month the plant used ${byUnit(month, 'net_qty')}.`, `Since April (${fy}) it has used ${byUnit(year, 'net_qty')}.`],
        how: 'Consumption is goods issued minus goods returned. The fiscal year runs from April to March.',
        next: 'Compare months in the chart. A sharp change is worth checking against shutdowns or maintenance.',
      }
    },
  },
  alerts: {
    tables: ['insight_alerts.json'],
    build: (d) => {
      const rows = d.rows('insight_alerts.json')
      const common = top(groupCount(rows, 'alert_type'))
      const predicted = rows.filter((r) => r.basis === 'Prediction').length
      return {
        says: [
          `${s(rows.length, 'alert')}, ${rows.filter((r) => r.severity === 'High').length} of high severity.`,
          common ? `The most common is “${label(common.key)}”, with ${common.value}.` : 'No alerts match the filters.',
          `${predicted} come from predictions and ${rows.length - predicted} from fixed rules.`,
        ],
        how: 'Rule alerts compare today’s records with set limits. Prediction alerts use the forecast, so they can be wrong.',
        next: 'Work through the high-severity alerts first. Each one names an owner and an action.',
      }
    },
  },
  forecast: {
    docs: ['forecast_backtest.json'],
    build: (d) => {
      const bt = d.doc<Backtest>('forecast_backtest.json')
      const types = Object.entries(bt.final_by_type).map(([key, v]) => ({ key, value: v.wape * 100 }))
      const worst = top(types)!
      const best = types.reduce((a, b) => (b.value < a.value ? b : a))
      return {
        says: [
          `Across all spares, the forecast was off by ${pct(bt.final_overall.wape * 100)} in a full-year test. A simple estimate was off by ${pct(bt.overall.naive.wape * 100)}.`,
          `It is most reliable for spares with ${best.key} demand (${pct(best.value)} error) and least reliable for ${worst.key} demand (${pct(worst.value)} error).`,
        ],
        how: 'The model learned from data up to the end of 2024 and was then compared with what was really used in 2025. Shutdowns, maintenance plans and seasons are inputs.',
        next: `Use the shaded range, not only the line. Review spares with ${worst.key} demand by hand before ordering. The test used complete maintenance plans; some 2026 plans are incomplete, so spares that depend on them may need more than the forecast shows.`,
      }
    },
  },
  requirements: {
    tables: ['requirement_forecast.json'],
    build: (d) => {
      const rows = d.rows('requirement_forecast.json')
      const ends = [...new Set(rows.map((r) => String(r.horizon_end)))].sort()
      return {
        says: ends.map((end) => {
          const need = rows.filter((r) => r.horizon_end === end && n(r.net_qty) > 0)
          return `To ${dateStr(end)}: ${s(need.length, 'spare')} to buy, ${byUnit(need, 'net_qty')}.`
        }),
        how: 'Need is forecast demand plus safety stock, minus current stock and orders due by that date.',
        next: 'Each period includes the one before it, so do not add them together. For order dates, open Purchase advice or the MRP run.',
      }
    },
  },
  'inventory-forecast': {
    docs: ['insight_inventory_forecast.json'],
    build: (d) => {
      const doc = d.doc<{ columns: string[]; rows: unknown[][]; stock_outs: { criticality: string }[]; backtest: { abs_pct_error: number; no_change_abs_pct_error: number }[] }>('insight_inventory_forecast.json')
      const at = (r: unknown[], c: string) => r[doc.columns.indexOf(c)]
      const outs = doc.stock_outs
      const first = doc.rows[0]
      const last = doc.rows[doc.rows.length - 1]
      const open = n(at(first, 'projected_opening_value_inr'))
      const close = n(at(last, 'projected_closing_value_inr'))
      const accuracy = (of: (b: (typeof doc.backtest)[number]) => number) => pct(100 - (doc.backtest.reduce((a, b) => a + of(b), 0) / doc.backtest.length) * 100)
      return {
        says: [
          `${s(outs.length, 'spare')} would run out at some point by then if nothing new is ordered, ${outs.filter((o) => o.criticality === 'VITAL').length} of them vital.`,
          `Inventory value is expected to ${close < open ? 'fall' : 'rise'} from ${inrShort(open)} to ${inrShort(close)} by the end of ${String(at(last, 'month'))}. Part of this is stock running out, not a saving.`,
          `Tested on October to December 2025, the method was ${accuracy((b) => b.abs_pct_error)} accurate, below the 90% target. Assuming stock stays the same scored ${accuracy((b) => b.no_change_abs_pct_error)}.`,
        ],
        how: 'Opening value plus expected deliveries, minus forecast consumption, for each month.',
        next: 'Use it as a stock-out warning, not as a prediction of inventory value. New purchases are not included.',
      }
    },
  },
  mrp: {
    tables: ['insight_mrp_eligibility.json', 'insight_rop_review.json'],
    docs: ['insight_forecast_caveats.json'],
    build: (d) => {
      const rows = d.rows('insight_mrp_eligibility.json')
      const ok = rows.filter((r) => r.mrp_recommendation === 'MRP Eligible').length
      const off = d.rows('insight_rop_review.json').filter((r) => Math.abs(n(r.rop_deviation_pct)) > 10).length
      return {
        says: [
          `${ok} of ${rows.length} spares are used often enough for automatic planning. The rest start as “No planning”.`,
          `For ${s(off, 'spare')}, the AI-suggested reorder point differs from the current one by more than 10%.`,
          `${s(d.doc<Caveats>('insight_forecast_caveats.json').findings[0].series.filter((r) => r.review_flag !== 'OK').length, 'spare')} have a 2026 forecast that is far too low, so their plan starts from 2025 use instead.`,
        ],
        how: 'MRP follows your parameters exactly: it compares stock and open orders with the reorder point or the forecast, then sizes and dates each order. AI supplies the demand forecast and the suggested levels.',
        next: 'Choose a spare, run MRP, then try the AI-suggested levels and compare. Send the result to Purchase advice when you are satisfied.',
      }
    },
  },
  pr: {
    tables: ['insight_pr_advice.json'],
    docs: ['insight_forecast_caveats.json', 'insight_pr_advice.json'],
    build: (d) => {
      const rows = d.rows('insight_pr_advice.json')
      const now = rows.filter((r) => r.action === 'Raise now')
      const big = biggest(rows, 'recommended_value_inr')
      return {
        says: [
          `The published advice covers ${s(rows.length, 'spare')}: ${now.length} to order now and ${rows.length - now.length} scheduled.`,
          `${s(d.doc<Caveats>('insight_forecast_caveats.json').findings[0].series.filter((r) => r.review_flag !== 'OK' && !d.doc<{ rows: unknown[][] }>('insight_pr_advice.json').rows.some((x) => x[0] === r.material_id)).length, 'spare')} with a forecast that is too low may be missing from it.`,
          big ? `The largest by value is ${name(big)}: ${qty(Math.round(n(big.recommended_qty)), String(big.uom))}, ${inrShort(n(big.recommended_value_inr))}.` : 'No advice matches the filters.',
        ],
        how: 'An order is due when stock plus open orders is forecast to reach the reorder point. The quantity fills stock to its maximum, rounded to the supplier’s minimum and pack size.',
        next: 'Review each item before approving it. Requisitions sent from the MRP run replace the advice for that spare and are marked in the Source column.',
      }
    },
  },
  criticality: {
    tables: ['insight_criticality_score.json'],
    build: (d) => {
      const rows = d.rows('insight_criticality_score.json')
      const high = rows.filter((r) => r.criticality_level === 'High')
      const first = biggest(rows, 'criticality_score')
      return {
        says: [
          `${high.length} of ${s(rows.length, 'spare')} score High.`,
          first ? `The highest is ${name(first)}, with a score of ${num(n(first.criticality_score))} and ${num(n(first.days_on_hand), 0)} days of stock.` : 'No spares match the filters.',
        ],
        how: 'The score combines four things: importance to the plant (40%), risk of running out (25%), stock compared with lead time (20%) and shutdown use (15%).',
        next: 'When money or time is limited, order the High spares first. The weights are assumptions for HZL to confirm.',
      }
    },
  },
  planning: {
    tables: ['insight_mrp_eligibility.json', 'insight_rop_review.json', 'insight_duplicates.json'],
    build: (d) => {
      const rop = d.rows('insight_rop_review.json')
      const up = rop.filter((r) => n(r.rop_deviation_pct) > 10).length
      const down = rop.filter((r) => n(r.rop_deviation_pct) < -10).length
      const pairs = d.rows('insight_duplicates.json').length
      return {
        says: [
          `The reorder point looks too low for ${s(up, 'spare')} and too high for ${down}.`,
          `${d.rows('insight_mrp_eligibility.json').filter((r) => r.mrp_recommendation === 'MRP Eligible').length} spares suit automatic planning.`,
          `${s(pairs, 'pair')} of material codes may be duplicates, and each needs checking.`,
        ],
        how: 'Suggested levels use 2025 demand, actual supplier lead times and how much both vary. Duplicates are found by comparing descriptions.',
        next: 'Too low risks running out; too high ties up money. Test a new level in the MRP run before changing it.',
      }
    },
  },
  notifications: {
    tables: ['insight_alerts.json'],
    build: (d) => {
      const rows = d.rows('insight_alerts.json')
      const owner = top(groupCount(rows, 'owner'))
      return {
        says: [
          `${s(rows.length, 'notification')} would go out, ${rows.filter((r) => r.severity === 'High').length} of high severity.`,
          owner ? `${owner.key} would receive the most, with ${owner.value}.` : 'No notifications match the filters.',
        ],
        how: 'Each alert becomes one notification, sent to the role that owns it.',
        next: 'These are previews. Nothing is sent until HZL’s email and push services are connected.',
      }
    },
  },
  value: {
    tables: ['insight_opportunity.json'],
    docs: ['insight_opportunity.json'],
    build: (d) => {
      const opp = d.rows('insight_opportunity.json')
      const all = d.doc<Opportunity>('insight_opportunity.json').summary
      const cat = top(groupSum(opp, 'category', 'opportunity_value_inr'))
      return {
        says: [
          `${s(opp.length, 'spare')} could release ${inrShort(sum(opp, 'opportunity_value_inr'))}.`,
          cat ? `Most of it is ${label(cat.key).toLowerCase()} stock, at ${inrShort(cat.value)}.` : 'No opportunity matches the filters.',
          `The scope’s target needs a cut of ${inrShort(all.required_reduction_inr)}. Across all spares, ${inrShort(all.opportunity_value_inr)} is available.`,
        ],
        how: 'Overstocked spares count the amount above maximum, and idle spares their full value. The target is 10% below the lowest month end of last fiscal year.',
        next: 'This is potential, not money already saved. It depends on using, returning or selling the stock.',
      }
    },
  },
  budget: {
    tables: ['insight_budget_vs_actual.json'],
    build: (d) => {
      const rows = d.rows('insight_budget_vs_actual.json').filter((r) => r.period_type === 'month' && String(r.period).startsWith('2025'))
      const budget = sum(rows, 'consumption_budget_inr')
      const actual = sum(rows, 'actual_consumption_inr')
      const plan = sum(rows, 'plan_value_inr')
      const po = sum(rows, 'actual_po_value_inr')
      const against = (a: number, b: number) => (b ? `${pct((Math.abs(a - b) / b) * 100)} ${a <= b ? 'under' : 'over'}` : 'not comparable with')
      return {
        says: [
          `In 2025, spares worth ${inrShort(actual)} were used, ${against(actual, budget)} the ${inrShort(budget)} budget.`,
          `Purchase orders came to ${inrShort(po)}, ${against(po, plan)} the ${inrShort(plan)} plan.`,
        ],
        how: 'These sentences add up the months of 2025. The charts below follow the period you select.',
        next: 'Check the largest variances. Under budget can mean savings, or work that was postponed.',
      }
    },
  },
  kpis: {
    docs: ['insight_kpis.json'],
    build: (d) => {
      const doc = d.doc<{ columns: string[]; rows: unknown[][] }>('insight_kpis.json')
      const status = doc.rows.map((r) => String(r[doc.columns.indexOf('status')]))
      const good = status.filter((x) => x === 'On track' || x === 'Met').length
      const behind = status.filter((x) => x === 'Behind').length
      const confirm = status.filter((x) => x === 'To confirm').length
      return {
        says: [`${good} of ${doc.rows.length} KPIs are met or on track.`, `${behind} ${behind === 1 ? 'is' : 'are'} behind target, shown as “Starting position”.`, `${confirm} ${confirm === 1 ? 'needs' : 'need'} confirming: the duplicate check found every known pair, plus extra pairs that may be wrong.`],
        how: 'Each KPI compares the current value with its target. For inventory KPIs the baseline is the lowest month end of earlier fiscal years.',
        next: 'The data is simulated and no advice has been acted on yet, so read these as the point to improve from.',
      }
    },
  },
  milestones: {
    docs: ['insight_opportunity.json'],
    build: (d) => {
      const wc = d.doc<Opportunity>('insight_opportunity.json').summary.working_capital_released_inr
      return {
        says: [`The plan expects ${inrShort(wc['3m'])} released in 3 months, ${inrShort(wc['6m'])} in 6 and ${inrShort(wc['12m'])} in 12.`],
        how: 'The release is phased at 30%, 60% and 100% of the total opportunity. This phasing is an assumption.',
        next: 'Agree the phasing with HZL before using these figures as commitments.',
      }
    },
  },
  'variable-pay': {
    docs: ['insight_variable_pay.json'],
    build: (d) => {
      const p = d.doc<{ quarter: string; nom_days_cut: number; smi_change_pct_vs_prior_qtr: number; payable_both_fall: boolean; gross_variable_pay_inr: number }>('insight_variable_pay.json')
      return {
        says: [
          `For ${p.quarter}, stock cover ${p.nom_days_cut >= 0 ? 'fell' : 'rose'} by ${num(Math.abs(p.nom_days_cut), 1)} days and slow-moving stock ${p.smi_change_pct_vs_prior_qtr > 0 ? 'rose' : 'fell'} by ${pct(Math.abs(p.smi_change_pct_vs_prior_qtr))}.`,
          p.payable_both_fall ? `Both fell, so ${inrShort(p.gross_variable_pay_inr)} would be payable.` : 'Both must fall for an incentive to be paid, so nothing is payable.',
        ],
        how: 'The scope of work sets an incentive rate for each range of improvement. Changes caused by HZL’s own initiatives are excluded.',
        next: 'This is a worked example on simulated data, not an amount owed.',
      }
    },
  },
  reports: {
    tables: ['materials.json', 'insight_alerts.json', 'insight_pr_advice.json'],
    build: (d) => ({
      says: [
        `The report covers ${s(inTotals(d.rows('materials.json')).length, 'spare')}, ${s(d.rows('insight_alerts.json').length, 'alert')} and ${s(d.rows('insight_pr_advice.json').length, 'purchase recommendation')}.`,
      ],
      how: 'Reports use the same data as the other pages. The list at the bottom shows where each file came from.',
      next: 'Print the summary for a meeting, or export a table as CSV to work on the figures.',
    }),
  },
}
