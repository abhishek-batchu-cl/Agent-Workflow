import { useMemo, useState } from 'react'
import { useApp } from '../app/state'
import { useDoc, useTable } from '../data/useTable'
import { applyFilters } from '../data/selectors'
import { Badge, Card, ErrorNote, Note, SectionTitle, Skeleton, Tile } from '../components/ui'
import { Chart } from '../components/Chart'
import { DataTable, type Col } from '../components/DataTable'
import type { Row } from '../data/types'
import { inrFull, inrShort, num, pct, qty } from '../data/format'
import { label } from '../data/labels'
import { loadDecisions, saveDecisions, type Decision } from '../data/decisions'

const TYPE: Record<string, string> = { VB: 'Automatic (VB)', ND: 'No planning (ND)' }

export function Planning() {
  const { filters } = useApp()
  const mrp = useTable('insight_mrp_eligibility.json')
  const rop = useTable('insight_rop_review.json')
  const hist = useTable('rop_history.json')
  const dup = useTable('insight_duplicates.json')
  const poc = useDoc<{ label_scores: Record<string, { found: number; missed: number; false_alarms: number }> }>('insight_poc.json')
  const dupScore = poc.data?.label_scores['10_duplicates']

  const mats = useTable('materials.json')
  const [decisions, setDecisions] = useState<Record<string, Decision>>(() => loadDecisions())
  const [picked, setPicked] = useState<string | null>(null)

  // The latest recorded change holds the setting in force today.
  const mrpRows = useMemo(() => {
    const current = new Map<string, string>()
    for (const r of [...(hist.rows ?? [])].sort((a, b) => String(a.change_date).localeCompare(String(b.change_date)))) current.set(String(r.material_id), String(r.mrp_type))
    return (mrp.rows ? applyFilters(mrp.rows, filters) : []).map((r): Row => {
      const now = current.get(String(r.material_id)) ?? null
      const wanted = r.mrp_recommendation === 'MRP Eligible' ? 'VB' : 'ND'
      return { ...r, current_type: now, wanted_type: wanted, change: now === null ? 'Not recorded' : now === wanted ? 'Keep' : 'Change' }
    })
  }, [mrp.rows, hist.rows, filters])
  const ropRows = useMemo(() => {
    const cost = new Map((mats.rows ?? []).map((m) => [m.material_id, Number(m.unit_cost_inr ?? 0)]))
    return (rop.rows ? applyFilters(rop.rows, filters) : [])
      .map((r): Row => {
        const now = Number(r.current_rop ?? 0)
        const next = Number(r.suggested_rop ?? 0)
        const off = Math.abs(Number(r.rop_deviation_pct ?? 0)) > 10
        return {
          ...r,
          advice: next === 0 ? 'Stop reordering' : !off ? 'Level is right, review safety stock' : next < now ? 'Lower' : 'Raise',
          change_qty: next - now,
          change_value_inr: (next - now) * (cost.get(r.material_id) ?? 0),
          decision: decisions[String(r.material_id)] ?? 'Open',
        }
      })
      .sort((a, b) => Math.abs(Number(b.change_value_inr)) - Math.abs(Number(a.change_value_inr)))
  }, [rop.rows, mats.rows, filters, decisions])
  const histRows = useMemo(() => (hist.rows ? applyFilters(hist.rows, filters) : []), [hist.rows, filters])
  const dupRows = useMemo(() => (dup.rows ? applyFilters(dup.rows, filters) : []), [dup.rows, filters])


  const eligible = mrpRows.filter((r) => String(r.mrp_recommendation) === 'MRP Eligible').length
  const lower = ropRows.filter((r) => r.advice === 'Lower' || r.advice === 'Stop reordering')
  const raise = ropRows.filter((r) => r.advice === 'Raise')
  const toChange = mrpRows.filter((r) => r.change === 'Change').length
  const value = (rs: Row[]) => Math.abs(rs.reduce((a, r) => a + Number(r.change_value_inr), 0))
  const selected = ropRows.find((r) => String(r.material_id) === picked)

  const decide = (d: Decision | null) => {
    const next = { ...decisions }
    if (d) next[picked!] = d
    else delete next[picked!]
    setDecisions(next)
    saveDecisions(next)
  }

  const mrpCols: Col[] = [
    { key: 'material_id', label: 'Material' },
    { key: 'material_description', label: 'Description' },
    { key: 'current_type', label: 'Setting now', format: (v) => (v ? TYPE[String(v)] ?? String(v) : 'Not recorded') },
    { key: 'wanted_type', label: 'Advised setting', format: (v) => TYPE[String(v)] },
    { key: 'change', label: 'Change?', tone: (v) => (v === 'Change' ? 'warn' : v === 'Keep' ? 'good' : undefined) },
    { key: 'months_used_last_12', label: 'Months used of 12', align: 'right' },
    { key: 'rule_class', label: 'Class', format: label },
    { key: 'material_type', label: 'Type' },
    { key: 'uom', label: 'UoM' },
    { key: 'mrp_recommendation', label: 'Recommendation', tone: (v) => (String(v) === 'MRP Eligible' ? 'good' : 'warn') },
    { key: 'demand_trend', label: 'Trend' },
    { key: 'issue_qty_h1_2025', label: 'H1 2025 issues', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'issue_qty_h2_2025', label: 'H2 2025 issues', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
  ]

  const ropCols: Col[] = [
    { key: 'material_id', label: 'Material' },
    { key: 'material_description', label: 'Description' },
    { key: 'advice', label: 'Advice', tone: (v) => (v === 'Raise' ? 'bad' : v === 'Lower' || v === 'Stop reordering' ? 'warn' : undefined) },
    { key: 'current_rop', label: 'Current ROP', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'suggested_rop', label: 'Suggested ROP', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'change_qty', label: 'Change', align: 'right', format: (v, r) => `${Number(v) > 0 ? '+' : ''}${qty(Math.round(Number(v)), String(r.uom ?? ''))}` },
    { key: 'change_value_inr', label: 'Effect on stock value', align: 'right', format: (v) => inrShort(Number(v)), title: (v) => inrFull(Number(v)) },
    { key: 'decision', label: 'Decision', tone: (v) => (v === 'Accepted' ? 'good' : v === 'Rejected' ? 'bad' : undefined) },
    { key: 'uom', label: 'UoM' },
    { key: 'avg_daily_demand', label: 'Avg daily demand', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'lead_time_mean_days', label: 'Lead time (d)', align: 'right', format: (v) => num(Number(v ?? 0), 1) },
    { key: 'rop_deviation_pct', label: 'ROP deviation', align: 'right', format: (v) => pct(Number(v ?? 0), 1), tone: (v) => (Math.abs(Number(v ?? 0)) > 10 ? 'bad' : undefined) },
    { key: 'current_safety_stock', label: 'Current SS', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'suggested_safety_stock', label: 'Suggested SS', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'ss_deviation_pct', label: 'SS deviation', align: 'right', format: (v) => pct(Number(v ?? 0), 1), tone: (v) => (Math.abs(Number(v ?? 0)) > 10 ? 'bad' : undefined) },
    { key: 'review_flag', label: 'Flagged (>10%)', format: (v) => (v === true || String(v) === 'Review' ? 'Yes' : 'No'), tone: (v) => (v === true || String(v) === 'Review' ? 'bad' : undefined) },
    { key: 'rop_change_count', label: 'Changes on record', align: 'right' },
  ]

  const histCols: Col[] = [
    { key: 'change_date', label: 'Change date' },
    { key: 'material_id', label: 'Material' },
    { key: 'uom', label: 'UoM' },
    { key: 'old_reorder_point_qty', label: 'Old ROP', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'new_reorder_point_qty', label: 'New ROP', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'avg_daily_demand_at_change', label: 'Avg daily demand then', align: 'right', format: (v, r) => qty(Number(v ?? 0), String(r.uom ?? '')) },
    { key: 'lead_time_days', label: 'Lead time (d)', align: 'right', format: (v) => num(Number(v ?? 0), 1) },
    { key: 'mrp_type', label: 'MRP type' },
    { key: 'change_reason', label: 'Reason' },
  ]

  const dupCols: Col[] = [
    { key: 'status', label: 'Status', format: label, tone: () => 'warn' },
    { key: 'material_group', label: 'Group', format: label },
    { key: 'material_id_a', label: 'Material A' },
    { key: 'description_a', label: 'Description A' },
    { key: 'material_id_b', label: 'Material B' },
    { key: 'description_b', label: 'Description B' },
    { key: 'similarity_score', label: 'Similarity', align: 'right', format: (v) => pct(Number(v ?? 0) * 100, 1), tone: (v) => (Number(v ?? 0) > 0.9 ? 'warn' : undefined) },
    { key: 'a_has_stock', label: 'A has stock', format: (v) => (v ? 'Yes' : 'No') },
    { key: 'b_has_stock', label: 'B has stock', format: (v) => (v ? 'Yes' : 'No') },
  ]

  const byMonth = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of histRows) {
      const k = String(r.change_date ?? '').slice(0, 7)
      if (!k) continue
      m.set(k, (m.get(k) ?? 0) + 1)
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [histRows])

  if (mrp.error ?? mats.error) return <ErrorNote message={String(mrp.error ?? mats.error)} />
  if (mrp.loading || rop.loading || mats.loading) return <Skeleton rows={4} />

  return (
    <div className="space-y-6">
      <SectionTitle title="Planning parameters" sub="Which spares suit automatic planning, where reorder levels have drifted, and which codes look duplicated." />

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="MRP settings to change" value={String(toChange)} sub={`On automatic ordering, but not used regularly. ${eligible} suit it.`} tone="warn" />
        <Tile label="Reorder points too high" value={String(lower.length)} sub={`Lowering them frees about ${inrShort(value(lower))}`} title={inrFull(value(lower))} tone="warn" />
        <Tile label="Reorder points too low" value={String(raise.length)} sub={`Raising them adds about ${inrShort(value(raise))}`} title={inrFull(value(raise))} tone="bad" />
        <Tile label="Possible duplicate pairs" value={String(dupRows.length)} sub={dupScore ? `${dupScore.found} known, ${dupScore.missed} missed, ${dupScore.false_alarms} extra to check` : 'Text similarity within a material group'} tone="warn" />
      </div>

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle
            title="Reorder point and safety stock review"
            sub="Largest effect on stock value first. Select a row to accept or reject the suggestion. The effect is the change in reorder point × unit cost, so it is an estimate."
            right={<Badge tone="neutral">Decisions are a preview</Badge>}
          />
          {selected && (
            <div className="flex flex-wrap items-center gap-3 text-sm mb-3" aria-live="polite">
              <span>
                {String(selected.material_id)}: {String(selected.advice).toLowerCase()}, from {qty(Math.round(Number(selected.current_rop)), String(selected.uom))} to{' '}
                {qty(Math.round(Number(selected.suggested_rop)), String(selected.uom))}
              </span>
              <button className="btn btn-primary" disabled={selected.decision === 'Accepted'} onClick={() => decide('Accepted')}>
                Accept
              </button>
              <button className="btn" disabled={selected.decision === 'Rejected'} onClick={() => decide('Rejected')}>
                Reject
              </button>
              <button className="btn" disabled={selected.decision === 'Open'} onClick={() => decide(null)}>
                Clear
              </button>
            </div>
          )}
        </div>
        <DataTable cols={ropCols} rows={ropRows} csvName="rop_review" pageSize={15} onRowClick={(r) => setPicked(String(r.material_id))} />
      </Card>

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle title="MRP eligibility" sub="Eligible when the material was used in at least 9 of the last 12 months and is active; otherwise Manual." />
        </div>
        <DataTable cols={mrpCols} rows={mrpRows} csvName="mrp_eligibility" pageSize={15} />
      </Card>

      <Card>
        <SectionTitle title="Reorder point changes by month" right={<Badge tone="neutral">History</Badge>} />
        <Chart
          ariaLabel="Reorder point changes by month"
          height={240}
          option={{
            tooltip: { trigger: 'axis' },
            xAxis: { type: 'category', data: byMonth.map((b) => b[0]) },
            yAxis: { type: 'value', name: 'changes' },
            series: [{ type: 'bar', data: byMonth.map((b) => b[1]) }],
          }}
        />
      </Card>

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle title="Reorder point change history" />
        </div>
        <DataTable cols={histCols} rows={histRows} csvName="rop_history" pageSize={15} />
      </Card>

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle title="Possible duplicate material codes" sub="Matched on description text within a material group, ignoring case, word order and small typos. Every pair is marked Needs review - nothing is merged." />
        </div>
        <DataTable cols={dupCols} rows={dupRows} csvName="duplicates" pageSize={15} />
      </Card>

      <Note>Duplicate detection is advisory; a pair is never merged automatically. Decisions are kept in this browser and are not sent to SAP.</Note>
    </div>
  )
}
