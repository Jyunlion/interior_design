import { vi } from 'vitest'

type Reply = { status?: number; body: unknown }
type Answer = Reply | (() => Reply)
export type Call = { method: string; path: string; body: unknown }

function pathOf(input: RequestInfo | URL): string {
  return String(input).replace(/^\/api/, '')
}

export function heldServer(answers: Record<string, Answer>) {
  const calls: Call[] = []
  const held = new Map<string, Promise<void>>()
  const failing = new Set<string>()
  const keyOf = (method: string, path: string) => Object.keys(answers).find((key) => key === `${method} ${path}`) ?? Object.keys(answers).find((key) => `${method} ${path}`.startsWith(key))

  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      const path = pathOf(input)
      calls.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined })
      const key = keyOf(method, path)
      if (key) {
        await held.get(key)
      }
      if (key && failing.has(key)) {
        return new Response('{}', { status: 500, headers: { 'Content-Type': 'application/json' } })
      }
      const answer = key ? answers[key] : { status: 404, body: { error: 'not_found' } }
      const reply = typeof answer === 'function' ? answer() : answer
      return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200, headers: { 'Content-Type': 'application/json' } })
    }),
  )

  return {
    sent: (method: string, path: string) => calls.filter((call) => call.method === method && call.path === path),
    hold: (key: string) => {
      let release: () => void = () => undefined
      held.set(key, new Promise((done) => (release = done)))
      return () => {
        held.delete(key)
        release()
      }
    },
    fail: (key: string) => {
      failing.add(key)
      return () => failing.delete(key)
    },
  }
}
