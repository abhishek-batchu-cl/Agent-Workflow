/** One render test per screen, against the real published files in public/data. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AppProvider } from '../app/state'
import { loadTable } from '../data/load'
import { applyFilters, EMPTY_FILTERS } from '../data/selectors'
import App from '../App'
import { NAV } from '../screens/registry'

// Published data lives at the repository root (vite publicDir is '../public').
const DATA = resolve(__dirname, '../../../public/data')

// jsdom has no canvas, so the ECharts canvas renderer cannot run here.
// The chart wrapper is replaced by its accessible label; chart rendering is
// verified in the browser instead (sandbox_browse), not in jsdom.
vi.mock('echarts-for-react', () => ({
  default: () => null,
}))

beforeAll(() => {
  Object.defineProperty(globalThis, 'matchMedia', {
    writable: true,
    value: (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }),
  })
  class RO {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  ;(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = RO
  vi.stubGlobal('fetch', async (url: string) => {
    const name = String(url).split('/data/')[1]
    try {
      const body = readFileSync(resolve(DATA, name), 'utf8')
      return { ok: true, status: 200, json: async () => JSON.parse(body) } as Response
    } catch {
      return { ok: false, status: 404, json: async () => ({}) } as Response
    }
  })
})

function renderAt(route: string) {
  window.location.hash = `#/${route}`
  return render(
    <AppProvider>
      <App />
    </AppProvider>,
  )
}

describe('every screen renders from the published data', () => {
  for (const n of NAV) {
    it(`renders ${n.id} with its heading and no missing-data error`, async () => {
      const { unmount, container } = renderAt(n.id)
      await waitFor(() => expect(container.querySelector('h2')).not.toBeNull(), { timeout: 30000 })
      expect(screen.queryByText('Could not load data')).toBeNull()
      // Every page explains itself, with real figures.
      const summary = await screen.findByRole('region', { name: 'AI summary' }, { timeout: 30000 })
      expect(summary.textContent).toContain('Explain this page')
      expect(summary.textContent).not.toMatch(/NaN|undefined|--|Infinity/)
      if (process.env.SHOW_SUMMARY) console.log(n.id, [...summary.querySelectorAll('li')].map((l) => l.textContent))
      // The plant label and the as-of date are on every screen via the shell.
      expect(screen.getAllByText(/HZL_DEMO_01/).length).toBeGreaterThan(0)
      unmount()
    }, 45000)
  }
})

describe('the shell', () => {
  it('shows the as-of date, last and next refresh and the synthetic-data note', async () => {
    renderAt('overview')
    await waitFor(() => expect(screen.getAllByText(/Data as of/).length).toBeGreaterThan(0), { timeout: 30000 })
    expect(screen.getAllByText(/Last refresh/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/synthetic data/).length).toBeGreaterThan(0)
  })

  it('names only Neon and Context Flow as the source', async () => {
    const { container } = renderAt('overview')
    await waitFor(() => expect(container.querySelector('h2')).not.toBeNull(), { timeout: 30000 })
    expect(container.textContent).toMatch(/Neon neondb.public via Context Flow/)
  })
})

describe('the MRP run', () => {
  it('plans with the entered parameters and sends the requisition to Purchase advice', async () => {
    localStorage.clear()
    const { container } = renderAt('mrp')
    fireEvent.change(await screen.findByLabelText('Material', { selector: '#mrp-material' }, { timeout: 30000 }), { target: { value: 'HZL1000155' } })
    fireEvent.change(screen.getByLabelText(/^Reorder point/), { target: { value: '80000' } })
    fireEvent.change(screen.getByLabelText(/^Maximum stock/), { target: { value: '70000' } })
    expect(screen.getByRole('button', { name: 'Run MRP' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/^Maximum stock/), { target: { value: '100000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run MRP' }))
    // Position 71,150 is below 80,000, so it orders 100,000 - 71,150 = 28,850 on the run date.
    expect(screen.getByText(/Next requisition: 28,850 EA on 31 Dec 2025/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Send next PR to Purchase advice' }))
    await waitFor(() => expect(screen.getByText(/1 requisition came from the MRP run/)).toBeInTheDocument(), { timeout: 30000 })
    // The advice is ranked by urgency, so look the spare up.
    fireEvent.change(screen.getAllByLabelText('Search table').pop()!, { target: { value: 'HZL1000155' } })
    const row = [...container.querySelectorAll('tbody tr')].find((r) => r.textContent?.includes('HZL1000155'))
    expect(row?.textContent).toContain('MRP run')
    expect(row?.textContent).toContain('28,850 EA')
    localStorage.clear()
  }, 60000)
})

describe('tables and filters', () => {
  it('sorts by a column heading, reverses, then restores the order', async () => {
    const { container } = renderAt('idle')
    const head = await screen.findByRole('button', { name: 'Idle days' }, { timeout: 30000 })
    const days = () => [...container.querySelectorAll('table')[0].querySelectorAll('tbody tr')].map((r) => Number(r.children[5].textContent?.replace(/,/g, '')))
    const before = days()
    fireEvent.click(head)
    expect(days()).toEqual([...before].sort((a, b) => b - a))
    fireEvent.click(screen.getByRole('button', { name: /Idle days/ }))
    expect(days()).toEqual([...before].sort((a, b) => a - b))
    fireEvent.click(screen.getByRole('button', { name: /Idle days/ }))
    expect(days()).toEqual(before)
  }, 45000)

  it('applies a material filter to tables that do not carry the column themselves', async () => {
    const { rows } = await loadTable('pipeline_open_pos.json')
    const mech = applyFilters(rows, { ...EMPTY_FILTERS, warehouse: 'HZL_DEMO_01_MECH' })
    expect(mech.length).toBeGreaterThan(0)
    expect(mech.length).toBeLessThan(rows.length)
  })
})

describe('planning decisions', () => {
  it('records an accepted reorder level', async () => {
    localStorage.clear()
    const { container } = renderAt('planning')
    await screen.findByText('Reorder point and safety stock review', {}, { timeout: 30000 })
    const firstRow = () => container.querySelector('table tbody tr')!
    fireEvent.click(firstRow())
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))
    expect(firstRow().textContent).toContain('Accepted')
    localStorage.clear()
  }, 45000)
})

describe('inventory at a glance', () => {
  it('leads with quantity and switches the charts to value', async () => {
    renderAt('overview')
    expect(await screen.findByText('Number of spares by movement class', {}, { timeout: 30000 })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Value' }))
    expect(screen.getByText('Inventory value by movement class')).toBeInTheDocument()
    expect(screen.getByText('Inventory value by material group')).toBeInTheDocument()
  }, 45000)
})
