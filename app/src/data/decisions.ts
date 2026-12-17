// Planner decisions on suggested reorder levels, kept in this browser. Preview only: nothing is sent to SAP.
export type Decision = 'Accepted' | 'Rejected'

const KEY = 'hzl-rop-decisions-v1'

export function loadDecisions(): Record<string, Decision> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Decision>
  } catch {
    return {}
  }
}

export const saveDecisions = (d: Record<string, Decision>) => localStorage.setItem(KEY, JSON.stringify(d))
