import { useMemo, useState } from 'react'
import { downloadCsv } from '../data/format'
import type { Row } from '../data/types'

export interface Col {
  key: string
  label: string
  align?: 'left' | 'right'
  format?: (v: unknown, r: Row) => string
  tone?: (v: unknown, r: Row) => 'good' | 'warn' | 'bad' | undefined
  title?: (v: unknown, r: Row) => string | undefined
}

export function DataTable({
  cols,
  rows,
  csvName,
  pageSize = 25,
  onRowClick,
  emptyText = 'No rows match the current filters.',
}: {
  cols: Col[]
  rows: Row[]
  csvName: string
  pageSize?: number
  onRowClick?: (r: Row) => void
  emptyText?: string
}) {
  const [page, setPage] = useState(0)
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<{ key: string; down: boolean } | null>(null)

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase()
    const found = t ? rows.filter((r) => cols.some((c) => String(r[c.key] ?? '').toLowerCase().includes(t))) : rows
    if (!sort) return found
    const blank = (v: unknown) => v === null || v === undefined || v === ''
    return [...found].sort((x, y) => {
      const a = x[sort.key]
      const b = y[sort.key]
      // Blanks stay at the end in both directions.
      if (blank(a) || blank(b)) return Number(blank(a)) - Number(blank(b))
      const d = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b))
      return sort.down ? -d : d
    })
  }, [rows, q, cols, sort])

  /** First click sorts (numbers from the largest), the second reverses, the third restores the original order. */
  const sortBy = (key: string) => {
    const startDown = typeof rows.find((r) => r[key] !== null && r[key] !== undefined)?.[key] === 'number'
    setSort((s) => (s?.key !== key ? { key, down: startDown } : s.down === startDown ? { key, down: !startDown } : null))
    setPage(0)
  }

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const p = Math.min(page, pages - 1)
  const view = filtered.slice(p * pageSize, p * pageSize + pageSize)

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 border-b border-line no-print">
        <input
          className="ctl w-full sm:w-64"
          placeholder="Search rows"
          aria-label="Search table"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setPage(0)
          }}
        />
        <div className="flex items-center gap-2">
          <span className="num text-xs text-muted">{filtered.length} rows</span>
          <button
            className="btn"
            onClick={() => downloadCsv(csvName, cols.map((c) => c.label), filtered.map((r) => cols.map((c) => r[c.key] ?? '')))}
          >
            Export CSV
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-8 text-center">
          <p className="text-sm text-muted">{emptyText}</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead className="sticky top-0 bg-surface2">
              <tr>
                {cols.map((c) => (
                  <th
                    key={c.key}
                    aria-sort={sort?.key === c.key ? (sort.down ? 'descending' : 'ascending') : 'none'}
                    className={`px-3 py-2 text-xs font-semibold text-muted whitespace-nowrap border-b border-line ${c.align === 'right' ? 'text-right' : ''}`}
                  >
                    <button className="font-semibold hover:text-fg" title="Sort by this column" onClick={() => sortBy(c.key)}>
                      {c.label}
                      {sort?.key === c.key && (sort.down ? ' ↓' : ' ↑')}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.map((r, i) => (
                <tr
                  key={i}
                  className={`border-b border-line hover:bg-surface2 ${onRowClick ? 'cursor-pointer' : ''}`}
                  onClick={onRowClick ? () => onRowClick(r) : undefined}
                >
                  {cols.map((c) => {
                    const v = r[c.key]
                    const tone = c.tone?.(v, r)
                    const cls = tone === 'good' ? 'text-good' : tone === 'warn' ? 'text-warn' : tone === 'bad' ? 'text-bad' : 'text-fg'
                    return (
                      <td
                        key={c.key}
                        title={c.title?.(v, r)}
                        className={`px-3 py-2 whitespace-nowrap ${c.align === 'right' ? 'text-right num' : ''} ${cls}`}
                      >
                        {c.format ? c.format(v, r) : v === null || v === undefined ? '--' : String(v)}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-between gap-2 p-3 border-t border-line no-print">
          <button className="btn" disabled={p === 0} onClick={() => setPage(p - 1)}>
            Previous
          </button>
          <span className="num text-xs text-muted">
            Page {p + 1} of {pages}
          </span>
          <button className="btn" disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>
            Next
          </button>
        </div>
      )}
    </div>
  )
}
