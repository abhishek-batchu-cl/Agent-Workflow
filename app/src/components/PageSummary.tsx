import { useEffect, useState } from 'react'
import { useApp } from '../app/state'
import { EXPLAINERS } from '../data/explain'
import { loadJson, loadTable } from '../data/load'
import { applyFilters } from '../data/selectors'
import type { Row } from '../data/types'
import { NO_FILTER } from '../screens/registry'
import { Badge } from './ui'

interface Loaded {
  route: string
  tables: Map<string, Row[]>
  docs: Map<string, unknown>
}

/** What the page shows, how it is worked out and what to do next, in plain words. */
export function PageSummary() {
  const { route, filters } = useApp()
  const explainer = EXPLAINERS[route]
  const [data, setData] = useState<Loaded | null>(null)

  useEffect(() => {
    if (!explainer) return
    let alive = true
    const { tables = [], docs = [] } = explainer
    Promise.all([
      Promise.all(tables.map(async (f) => [f, (await loadTable(f)).rows] as const)),
      Promise.all(docs.map(async (f) => [f, await loadJson<unknown>(f)] as const)),
    ])
      .then(([t, d]) => alive && setData({ route, tables: new Map(t), docs: new Map(d) }))
      // The page below reports a file that cannot be loaded.
      .catch(() => alive && setData(null))
    return () => {
      alive = false
    }
  }, [route, explainer])

  if (!explainer || data?.route !== route) return null

  const text = explainer.build({
    rows: (f) => (NO_FILTER.has(route) ? data.tables.get(f)! : applyFilters(data.tables.get(f)!, filters)),
    doc: <T,>(f: string) => data.docs.get(f) as T,
  })

  return (
    <section aria-label="AI summary" className="card p-4 mb-6">
      <Badge tone="accent">AI summary</Badge>
      <ul className="mt-2 space-y-1 text-sm text-fg list-disc pl-5">
        {text.says.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <details className="mt-3 text-sm text-muted">
        <summary className="cursor-pointer select-none text-accent">Explain this page</summary>
        <dl className="mt-2 space-y-2 max-w-3xl">
          <div>
            <dt className="font-medium text-fg">How it is worked out</dt>
            <dd>{text.how}</dd>
          </div>
          <div>
            <dt className="font-medium text-fg">What to do with it</dt>
            <dd>{text.next}</dd>
          </div>
        </dl>
        <p className="mt-2 text-xs text-faint">The wording was drafted with AI. The figures are calculated from this page’s data.</p>
      </details>
    </section>
  )
}
