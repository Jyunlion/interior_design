import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, CrewReadiness, ReadinessGap } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import CrewReadinessGaps from './CrewReadinessGaps.tsx'
import ScheduleTab from './ScheduleTab.tsx'
import { addDays } from '../../lib/dateText.ts'

vi.mock('./ClientAppointments.tsx', () => ({ default: () => null }))
vi.mock('./lazyMoveIn.ts', () => ({ MoveInCard: () => null }))
vi.mock('./CaseCrewIssues.tsx', () => ({ default: () => null }))

const startsOn = addDays(todayInTaipei(), 3)

function caseWith(readiness: CrewReadiness[] = []): Case {
  return { id: 7, name: '林宅', clientName: '林小姐', address: '', summary: { pendingSelections: 4, crewReadiness: readiness } } as unknown as Case
}

function readinessWith(...gaps: ReadinessGap[]): CrewReadiness {
  return { assignmentId: 5, trade: '泥作', crewName: '阿泥', startsOn, gaps }
}

function stubApi(responses: Record<string, unknown>) {
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const call = `${init?.method ?? 'GET'} ${String(input)}`
      calls.push(call)
      return Promise.resolve(new Response(JSON.stringify(responses[call] ?? []), { headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return calls
}

function lineText(name: string): string {
  return new URL(screen.getByRole('link', { name }).getAttribute('href') ?? '').searchParams.get('text') ?? decodeURIComponent(screen.getByRole('link', { name }).getAttribute('href') ?? '')
}

function renderGaps(readiness: CrewReadiness, onChanged = vi.fn()) {
  render(<CrewReadinessGaps caseData={caseWith([readiness])} readiness={readiness} onChanged={onChanged} />)
  return onChanged
}

describe('CrewReadinessGaps', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reminds the client about selections already sent and records the reminder', async () => {
    const calls = stubApi({ 'POST /api/cases/7/selections-link': { token: 'sel-1' } })
    const onChanged = renderGaps(readinessWith({ kind: 'selections', names: ['浴室 壁磚'], sent: true }))
    expect(screen.getByRole('region', { name: '泥作進場前還缺' })).toHaveTextContent('進場前還缺 1 項')
    fireEvent.click(screen.getByRole('button', { name: 'LINE 提醒業主：業主還沒確認 1 項選材：浴室 壁磚' }))
    expect(await screen.findByText('提醒業主確認選材')).toBeInTheDocument()
    expect(lineText('傳到 LINE')).toContain('之前傳給您的選材還有 4 項等您確認')
    fireEvent.click(screen.getByRole('link', { name: '傳到 LINE' }))
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(calls).toContain('POST /api/cases/7/selections-reminded')
  })

  it('turns off the missing drawing reminder for the case in one tap, and back on', async () => {
    const calls = stubApi({})
    const onChanged = vi.fn()
    const readiness = readinessWith({ kind: 'drawing_missing', names: ['水電開關插座圖'] })
    render(
      <MemoryRouter>
        <CrewReadinessGaps caseData={caseWith([readiness])} readiness={readiness} onChanged={onChanged} />
      </MemoryRouter>,
    )
    expect(screen.getByText('還沒有圖：水電開關插座圖')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '圖用 LINE 傳，這案不提醒' }))
    fireEvent.click(await screen.findByRole('button', { name: '復原「缺的圖」' }))
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalledTimes(2))
    expect(calls).toEqual(Array(2).fill('PUT /api/cases/7/drawing-set/reminder'))
    expect(screen.queryByRole('button', { name: '復原「缺的圖」' })).not.toBeInTheDocument()
  })

  it('points a missing key to where both sides are told, and says when that is already arranged', () => {
    stubApi({})
    const gap = { kind: 'keys', id: 4, names: ['大門鑰匙'], holder: { kind: 'crew', name: '王師傅' } } as const
    renderGaps({ ...readinessWith({ ...gap, names: ['大門鑰匙'] }), startsOn: addDays(todayInTaipei(), 1) })
    expect(screen.getByRole('link', { name: '準備交接' })).toHaveAttribute('href', '#site-keys')
    cleanup()
    renderGaps(readinessWith({ ...gap, names: ['大門鑰匙'], arranged: true }))
    expect(screen.getByText('大門鑰匙在王師傅那裡，約好了還沒拿到')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '看交接' })).toHaveAttribute('href', '#site-keys')
  })

  it('tells the crew about a changed drawing from the schedule', async () => {
    const crew = { documentId: 12, groupId: 10, title: '配電圖', version: 2, updatedAt: '2026-12-22T02:00:00Z', contentType: 'image/png', assignmentId: 5, trade: '泥作', crewName: '阿泥', startsOn, state: 'waiting', changes: [{ version: 2, updatedAt: '2026-12-22T02:00:00Z', note: '洩水改方向' }] }
    stubApi({ 'GET /api/cases/7/drawing-views': { crews: [{ ...crew, assignmentId: 4 }, crew], views: [] }, 'POST /api/schedule/5/link': { token: 'crew-1' } })
    renderGaps(readinessWith({ kind: 'drawing_update', id: 12, names: ['配電圖 第 2 版'] }))
    fireEvent.click(screen.getByRole('button', { name: 'LINE 傳給師傅：圖面更新，師傅還沒按「我看過新版」：配電圖 第 2 版' }))
    expect(await screen.findByText('告訴師傅圖面更新了')).toBeInTheDocument()
    expect(lineText('傳到 LINE')).toContain('這版改了：洩水改方向')
    expect(screen.getByRole('link', { name: '預覽師傅畫面' })).toHaveAttribute('href', expect.stringContaining('crew-1'))
  })

  it('sends selections the client has never seen without counting it as a reminder', async () => {
    const calls = stubApi({ 'POST /api/cases/7/selections-link': { token: 'sel-1' } })
    renderGaps(readinessWith({ kind: 'selections', names: ['浴室 壁磚'] }))
    fireEvent.click(screen.getByRole('button', { name: /^LINE 傳給業主：/ }))
    fireEvent.click(await screen.findByRole('link', { name: '傳到 LINE' }))
    await vi.waitFor(() => expect(calls).toEqual(['POST /api/cases/7/selections-link', 'POST /api/share-links/sel-1/sent']))
  })

  it('sends a drawing that never left the app as a first request', async () => {
    const plan = { id: 9, title: '浴室立面圖', version: 1 }
    const calls = stubApi({ 'POST /api/documents/9/approval': { token: 'draw-1' }, 'GET /api/cases/7/documents': [plan] })
    const onChanged = renderGaps(readinessWith({ kind: 'drawing', id: 9, names: ['浴室立面圖 第 1 版'] }))
    fireEvent.click(screen.getByRole('button', { name: /^LINE 傳給業主：圖面還沒傳給業主簽/ }))
    expect(await screen.findByText('請業主簽圖面')).toBeInTheDocument()
    expect(lineText('傳到 LINE')).not.toContain('之前傳給您')
    expect(calls).not.toContain('POST /api/share-links/draw-1/sent')
    fireEvent.click(screen.getByRole('link', { name: '傳到 LINE' }))
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(calls).toContain('POST /api/share-links/draw-1/sent')
  })

  it('asks the vendor and the client about a late material and an unsigned drawing', async () => {
    const order = { id: 3, caseId: 7, item: '地磚', vendor: '大同建材', note: '', trade: '泥作', orderedOn: '2026-12-10', expectedOn: addDays(startsOn, 2), arrivedOn: '', crewStartsOn: startsOn, warnings: ['late_for_crew'] }
    const calls = stubApi({ 'GET /api/cases/7/material-orders': { orders: [order], trades: [] }, 'POST /api/documents/9/approval': { token: 'draw-1' } })
    renderGaps(readinessWith({ kind: 'material', id: 3, names: ['地磚'], dueOn: order.expectedOn }, { kind: 'drawing', id: 9, names: ['浴室立面圖 第 1 版'], sent: true }))
    fireEvent.click(screen.getByRole('button', { name: /^LINE 問廠商：地磚/ }))
    expect(await screen.findByText('問廠商什麼時候到')).toBeInTheDocument()
    expect(lineText('傳到 LINE')).toContain('大同建材您好，想確認「林宅」訂的 地磚')
    fireEvent.click(screen.getByRole('button', { name: /^LINE 提醒業主：/ }))
    expect(await screen.findByText('提醒業主簽圖面')).toBeInTheDocument()
    expect(calls).toContain('POST /api/documents/9/approval')
  })

  it('points to the place that settles rework and waiting issues', () => {
    renderGaps(readinessWith({ kind: 'rework', id: 2, trade: '水電' }, { kind: 'issue', id: 8, trade: '水電', names: ['管線衝突'] }))
    expect(screen.getByRole('link', { name: '看水電' })).toHaveAttribute('href', '#schedule-2')
    expect(screen.getByRole('link', { name: '看問題' })).toHaveAttribute('href', '#crew-issues')
  })

  it('keeps a single send button when the crew has not confirmed', async () => {
    const assignment = {
      id: 5, caseId: 7, caseName: '林宅', caseAddress: '', siteRules: '', trade: '泥作', crewName: '阿泥', crewPhone: '', startsOn, endsOn: startsOn, note: '', agreedPay: 60000, dayRate: null, sundayWork: false,
      confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, laborDays: [], offDays: [], openPunchItems: 0,
    }
    stubApi({ 'GET /api/cases/7/schedule': [assignment], 'POST /api/schedule/5/link': { token: 'crew-1', work: { hasConfirmedQuote: false, items: [] } } })
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseWith([readinessWith({ kind: 'crew' })])} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('還沒請師傅確認進場')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '傳給師傅' }))
    expect(await screen.findByText('連結已產生，傳給師傅')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '傳給師傅' })).toBeNull()
  })
})
