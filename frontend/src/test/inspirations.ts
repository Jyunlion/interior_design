import { vi } from 'vitest'
import type { Inspiration } from '../api/types.ts'

export function inspiration(id: number, given: Partial<Inspiration> = {}): Inspiration {
  return { id, room: '', styles: [], note: '', source: '', favourite: false, createdAt: '2026-12-01T00:00:00Z', withoutConsent: false, proposedCases: 0, likedByCases: 0, dislikedByCases: 0, ...given }
}

export type SentRequest = { method: string; url: string; body: unknown }

export function serveJson(answer: (request: SentRequest) => unknown): SentRequest[] {
  const sent: SentRequest[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const body = init?.body instanceof FormData ? 'photo' : init?.body ? JSON.parse(String(init.body)) : undefined
      const request = { method: init?.method ?? 'GET', url: String(input), body }
      sent.push(request)
      const answered = answer(request)
      return answered === undefined ? new Response(null, { status: 204 }) : new Response(JSON.stringify(answered), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }),
  )
  return sent
}
