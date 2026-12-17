import { describe, expect, it } from 'vitest'
import { comparePriority, cover, priorityOf, shortageAction } from './cover'
import { addDays, type MrpInput } from './mrp'

const input = (o: Partial<MrpInput> = {}): MrpInput => ({
  asOf: '2025-12-31',
  available: 50,
  receipts: [],
  demand: Array.from({ length: 20 }, (_, i) => ({ ds: addDays('2026-01-01', i), qty: 10 })),
  ...o,
})

describe('stock cover', () => {
  it('finds the first day demand cannot be met', () => {
    expect(cover(input(), false).runsOut).toBe('2026-01-06')
    expect(cover(input({ available: 500 }), false).runsOut).toBeNull()
  })
  it('uses last year when the forecast is far too low', () => {
    expect(cover(input({ lastYear: 365 * 25 }), true).runsOut).toBe('2026-01-03')
  })
  it('tells a planner what to do', () => {
    const act = (date?: string) => shortageAction(cover(input({ receipts: date ? [{ date, qty: 5 }] : [] }), false))
    expect(act()).toBe('Raise a PR')
    expect(act('2025-12-21')).toBe('Chase the overdue order')
    expect(act('2026-01-06')).toBe('Delivery arrives in time')
    expect(act('2026-01-07')).toBe('Expedite: runs out before delivery')
  })
})

describe('purchase priority', () => {
  it('depends on when the order is due and how critical the spare is', () => {
    expect(priorityOf('VITAL', 0)).toBe('High')
    expect(priorityOf('DESIRABLE', 0)).toBe('Medium')
    expect(priorityOf('VITAL', 31)).toBe('Low')
  })
  it('puts vital before essential, then the soonest run-out', () => {
    const r = (criticality: string, runsOut: string | null, priority = priorityOf(criticality, 0)) => ({ criticality, runsOut, priority })
    const sorted = [r('DESIRABLE', '2026-01-01'), r('ESSENTIAL', null), r('VITAL', '2026-03-01'), r('VITAL', '2026-02-01')].sort(comparePriority)
    expect(sorted.map((x) => [x.criticality, x.runsOut])).toEqual([
      ['VITAL', '2026-02-01'],
      ['VITAL', '2026-03-01'],
      ['ESSENTIAL', null],
      ['DESIRABLE', '2026-01-01'],
    ])
  })
})
