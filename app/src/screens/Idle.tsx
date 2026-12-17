import { useMemo } from 'react'
import { useApp } from '../app/state'
import { useTable, useDoc } from '../data/useTable'
import { applyFilters, inTotals, sum } from '../data/selectors'
import { Badge, Card, ErrorNote, Note, SectionTitle, Skeleton, Tile, Details } from '../components/ui'
import { Chart } from '../components/Chart'
import { DataTable, type Col } from '../components/DataTable'
import { inrFull, inrShort, num, pct } from '../data/format'
import type { Row } from '../data/types'
import { label } from '../data/labels'

interface SmNmDoc {
  rows: unknown[][]
  columns: string[]
  obsolescence_conversion_by_fy: { fy: string; newly_obsolete_value_inr: number; newly_obsolete_materials?: number }[]
  conversion_basis: string
}

interface PredDoc {
  backtest: { horizon: string; horizon_end: string; tp: number; fp: number; fn: number; precision: number; recall: number }[]
}

// The class keys exactly as published in materials.json (rule_class) and insight_sm_nm_obsolete.json.
const OBSOLETE = 'OBSOLETE'
const IDLE_CLASSES = ['SM', 'NM', OBSOLETE]

export function Idle() {
  const { filters } = useApp()
  const mats = useTable('materials.json')
  const smnm = useDoc<SmNmDoc>('insight_sm_nm_obsolete.json')
  const pred = useTable('insight_predicted_sm_nm.json')
  const predDoc = useDoc<PredDoc>('insight_predicted_sm_nm.json')

  const rows = useMemo(() => (mats.rows ? applyFilters(inTotals(mats.rows), filters) : []), [mats.rows, filters])
  const predRows = useMemo(() => (pred.rows ? applyFilters(pred.rows, filters) : []), [pred.rows, filters])

  const byClass = useMemo(() => {
    const m = new Map<string, { materials: number; value: number }>()
    for (const r of rows) {
      const k = String(r.rule_class)
      const e = m.get(k) ?? { materials: 0, value: 0 }
      e.materials += 1
      e.value += Number(r.inventory_value_inr ?? 0)
      m.set(k, e)
    }
    return m
  }, [rows])

  if (mats.error) return <ErrorNote message={mats.error} />
  if (mats.loading || !mats.rows) return <Skeleton rows={5} />

  const get = (k: string) => byClass.get(k) ?? { materials: 0, value: 0 }
  const totalValue = sum(rows, 'inventory_value_inr')
  const idleValue = get('SM').value + get('NM').value + get(OBSOLETE).value

  const conv = smnm.data?.obsolescence_conversion_by_fy ?? []

  const detailCols: Col[] = [
    { key: 'material_id', label: 'Material' },
    { key: 'material_description', label: 'Description' },
    { key: 'material_type', label: 'Type' },
    { key: 'material_group', label: 'Group', format: label },
    { key: 'uom', label: 'UoM' },
    { key: 'idle_days', label: 'Idle days', align: 'right', format: (v) => num(Number(v ?? 0), 0), tone: (v) => (Number(v ?? 0) > 365 ? 'bad' : Number(v ?? 0) > 90 ? 'warn' : undefined) },
    { key: 'rule_class', label: 'Class', format: label },
    { key: 'flag_class', label: 'Class in source', format: label },
    { key: 'class_mismatch', label: 'Mismatch', format: (v) => (v ? 'Yes' : 'No'), tone: (v) => (v ? 'warn' : undefined) },
    { key: 'last_issue_261_date', label: 'Last issue' },
    { key: 'inventory_value_inr', label: 'Value', align: 'right', format: (v) => inrShort(Number(v ?? 0)), title: (v) => inrFull(Number(v ?? 0)) },
  ]

  const predCols: Col[] = [
    { key: 'material_id', label: 'Material' },
    { key: 'material_description', label: 'Description' },
    { key: 'horizon', label: 'Horizon' },
    { key: 'horizon_end', label: 'Horizon end' },
    { key: 'projected_idle_days', label: 'Projected idle days', align: 'right', format: (v) => num(Number(v ?? 0), 0) },
    { key: 'predicted_class', label: 'Prediction', format: label, tone: () => 'warn' },
    { key: 'demand_type', label: 'Demand type', format: label },
    { key: 'risk_score', label: 'Risk score', align: 'right', format: (v) => num(Number(v ?? 0), 2) },
    { key: 'risk_level', label: 'Risk', tone: (v) => (String(v) === 'High' ? 'bad' : String(v) === 'Medium' ? 'warn' : undefined) },
    { key: 'inventory_value_inr', label: 'Value', align: 'right', format: (v) => inrShort(Number(v ?? 0)), title: (v) => inrFull(Number(v ?? 0)) },
    { key: 'reason', label: 'Why' },
  ]

  const bt = (predDoc.data?.backtest ?? []) as { horizon: string; horizon_end: string; tp: number; fp: number; fn: number; precision: number; recall: number }[]

  return (
    <div className="space-y-6">
      <SectionTitle
        title="Slow, non-moving and obsolete"
        sub="Which spares are tying up money without being used?"
      />
      <Details>Days since the last issue: active 0-90, slow-moving 91-180, non-moving 181-365, obsolete over 365.</Details>

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Slow moving (91-180 d)" value={inrShort(get('SM').value)} title={inrFull(get('SM').value)} sub={`${get('SM').materials} materials`} tone="warn" />
        <Tile label="Non moving (181-365 d)" value={inrShort(get('NM').value)} title={inrFull(get('NM').value)} sub={`${get('NM').materials} materials`} tone="warn" />
        <Tile label="Obsolete (over 365 d)" value={inrShort(get(OBSOLETE).value)} title={inrFull(get(OBSOLETE).value)} sub={`${get(OBSOLETE).materials} materials`} tone="bad" />
        <Tile label="Idle share of inventory" value={pct(totalValue ? (idleValue / totalValue) * 100 : 0)} sub={`${inrShort(idleValue)} of ${inrShort(totalValue)}`} />
      </div>

      <Card>
        <SectionTitle
          title="Obsolescence conversion by fiscal year"
          sub={smnm.data?.conversion_basis ?? 'Newly obsolete value per fiscal year (Apr-Mar).'}
        />
        {conv.length === 0 ? (
          <Note>No conversion history published.</Note>
        ) : (
          <Chart
            ariaLabel="Newly obsolete value by fiscal year"
            height={260}
            option={{
              tooltip: { trigger: 'axis', valueFormatter: (v: number) => inrFull(v) },
              xAxis: { type: 'category', data: conv.map((c) => c.fy) },
              yAxis: { type: 'value', axisLabel: { formatter: (v: number) => inrShort(v) } },
              series: [{ type: 'bar', barMaxWidth: 44, data: conv.map((c) => c.newly_obsolete_value_inr) }],
            }}
          />
        )}
      </Card>

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle title="Idle material detail" />
        </div>
        <DataTable cols={detailCols} rows={rows.filter((r) => IDLE_CLASSES.includes(String(r.rule_class))) as Row[]} csvName="sm_nm_obsolete" />
      </Card>

      <Card className="p-0">
        <div className="p-4 pb-0">
          <SectionTitle
            title="Active materials at risk"
            sub="“Slow-moving” means no use is expected for more than 90 days. “Demand falling” means the spare is still used, but much less than before."
            right={<Badge tone="info">Prediction</Badge>}
          />
        </div>
        <DataTable cols={predCols} rows={predRows} csvName="predicted_sm_nm" emptyText="No material is at risk under these filters." />
      </Card>

      {bt.length > 0 && (
        <Card>
          <SectionTitle title="Prediction backtest to 31 Dec 2025" sub="This tests a simpler rule than the list above: a sharp recent fall, or use in six months or fewer. It does not measure how accurate the list is." right={<Badge tone="info">Backtest</Badge>} />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface2">
                <tr>
                  {['Horizon', 'Horizon end', 'True positives', 'False positives', 'False negatives', 'Precision', 'Recall'].map((h) => (
                    <th key={h} className="px-3 py-2 text-xs font-semibold text-muted border-b border-line">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bt.map((v) => (
                  <tr key={v.horizon} className="border-b border-line">
                    <td className="px-3 py-2">{v.horizon}</td>
                    <td className="px-3 py-2 num">{v.horizon_end}</td>
                    <td className="px-3 py-2 num">{v.tp}</td>
                    <td className="px-3 py-2 num">{v.fp}</td>
                    <td className="px-3 py-2 num">{v.fn}</td>
                    <td className="px-3 py-2 num">{pct(v.precision * 100)}</td>
                    <td className="px-3 py-2 num">{pct(v.recall * 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}
