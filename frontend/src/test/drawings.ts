import type { DrawingSet, CaseCrewAssignment, CaseDocument, CaseDrawingViews, DrawingPlan, DrawingReview, EarlierPins } from '../api/types.ts'
import { vi } from 'vitest'

export function drawing(id: number, title: string, changes: Partial<CaseDocument> = {}): CaseDocument {
  return {
    id,
    caseId: 7,
    groupId: id,
    title,
    category: 'drawing',
    version: 1,
    contentType: 'image/png',
    size: 150000,
    note: '',
    clientVisible: true,
    createdAt: '2026-12-01T02:00:00Z',
    latest: true,
    approval: null,
    preview: 'original',
    ...changes,
  }
}

export type Sent = { method: string; path: string; body: unknown }

type Server = {
  documents: CaseDocument[]
  crews?: Partial<CaseCrewAssignment>[]
  crewViews?: Partial<CaseDrawingViews>
  plan?: Partial<DrawingPlan>
  earlierPins?: EarlierPins
  reviews?: { enabled: boolean; reviews: DrawingReview[] }
  set?: DrawingSet
  answer?: (sent: Sent) => unknown
}

const answered = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

export function serveDrawings(server: Server): Sent[] {
  const sent: Sent[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).replace(/^\/api/, '')
      const method = init?.method ?? 'GET'
      if (method !== 'GET') {
        const request = { method, path, body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : init?.body }
        sent.push(request)
        const reply = await server.answer?.(request)
        return reply instanceof Response ? reply : reply === undefined ? answered(null, 204) : answered(reply)
      }
      if (path === '/cases/7') {
        return answered({ id: 7, name: '陳宅', clientName: '陳先生' })
      }
      if (path.endsWith('/documents')) {
        return answered(server.documents)
      }
      if (path.endsWith('/drawing-views')) {
        return answered({ crews: [], views: [], ...server.crewViews })
      }
      if (path.endsWith('/drawing-set')) {
        return answered(server.set ?? { sheets: [], hasTrades: true })
      }
      if (path.endsWith('/drawing-reviews')) {
        return answered(server.reviews ?? { enabled: false, reviews: [] })
      }
      if (path.endsWith('/plan-spots')) {
        return answered({ drawings: [], spots: [] })
      }
      if (path.endsWith('/plan')) {
        return answered({ groupId: Number(path.split('/').at(-2)), page: 0, marks: [], items: [], ...server.plan })
      }
      if (path.endsWith('/earlier-pins')) {
        return answered(server.earlierPins ?? { known: false, marks: [], items: [], changes: [] })
      }
      return answered(path.endsWith('/schedule') ? (server.crews ?? []) : [])
    }),
  )
  return sent
}
