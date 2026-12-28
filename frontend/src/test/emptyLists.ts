import { vi } from 'vitest'

const empty: Record<string, unknown> = {
  needs: { needs: [] },
  outlets: { outlets: [] },
  lights: { lights: [] },
  doors: { doors: [] },
  aircons: { aircons: [] },
  cabinets: { cabinets: [] },
  surfaces: { rooms: [], choices: [], finishes: [] },
  selections: [],
  'cash-gap': { lowest: null, missing: [], leftOut: [], suggestions: [], items: [] },
}

export const emptyListAnswers = Object.fromEntries(Object.entries(empty).map(([name, body]) => [`GET /cases/7/${name}`, { body }]))

export function serveEmptyLists(over: Record<string, unknown> = {}) {
  const served = fetch
  const answers = { ...empty, ...over }
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const name = /\/cases\/\d+\/([\w-]+)$/.exec(String(input))?.[1] ?? ''
      return (init?.method ?? 'GET') === 'GET' && Object.hasOwn(answers, name)
        ? Promise.resolve(new Response(JSON.stringify(answers[name]), { headers: { 'Content-Type': 'application/json' } }))
        : served(input, init)
    }),
  )
}
