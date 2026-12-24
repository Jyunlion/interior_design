import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewScheduleShare, CrewStatementShare, HandoverItem, Quote, ShareView } from '../api/types.ts'
import SharePage from './SharePage.tsx'
import { settleEffects } from '../test/settle.ts'
import '../test/loadedShareViews.ts'

const refusedMessage = '內容剛更新過，這次沒有送出。請重新整理頁面，看過新的內容再決定'
const noticeTitle = '內容剛更新過，剛才沒有送出'

type AnyShare = ShareView | CrewScheduleShare | CrewStatementShare

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

function openStalePage(stale: AnyShare, fresh: AnyShare, agreed: AnyShare, freshSeen: string) {
  let loads = 0
  const sent: { seen?: string[] }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== 'POST') {
        loads += 1
        return jsonResponse(loads === 1 ? stale : fresh)
      }
      const body = JSON.parse(String(init.body))
      sent.push(body)
      return body.seen?.[0] === freshSeen ? jsonResponse(agreed) : jsonResponse({ error: 'content_changed', message: refusedMessage }, 409)
    }),
  )
  render(
    <MemoryRouter initialEntries={['/s/abc']}>
      <Routes>
        <Route path="/s/:token" element={<SharePage />} />
      </Routes>
    </MemoryRouter>,
  )
  return sent
}

function handoverView(note: string, fingerprint: string, receivedAt: string | null, signed = false): ShareView {
  const item: HandoverItem = { id: 1, caseId: 1, position: 0, name: '大門鑰匙', quantity: 3, note, photoId: null, receivedAt, createdAt: '2026-12-19T02:00:00Z' }
  return {
    kind: 'handover',
    case: { name: '林宅', address: '', clientName: '林小姐' },
    fingerprint,
    handover: { items: [item], signedAt: signed ? '2026-12-20T02:00:00Z' : null, signedBy: signed ? '林小姐' : '', signed },
  }
}

function stubCanvas() {
  const context = { scale: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn() }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,c2ln')
}

function sign() {
  const pad = screen.getByRole('img', { name: '簽名區' })
  fireEvent.pointerDown(pad, { pointerId: 1, clientX: 10, clientY: 10 })
  fireEvent.pointerMove(pad, { pointerId: 1, clientX: 40, clientY: 20 })
  fireEvent.pointerUp(pad, { pointerId: 1 })
}

describe('SharePage when the designer changed the content after it was opened', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('shows the new content, keeps the name and signature, and sends what is now on screen', async () => {
    stubCanvas()
    const received = '2026-12-19T03:00:00Z'
    const sent = openStalePage(handoverView('', 'old', received), handoverView('其中一支之後補', 'new', received), handoverView('其中一支之後補', 'new', received, true), 'new')
    fireEvent.change(await screen.findByLabelText('您的姓名'), { target: { value: '林小姐' } })
    sign()
    fireEvent.click(screen.getByRole('button', { name: '我確認都收到了' }))

    const notice = await screen.findByRole('alert')
    expect(notice).toHaveTextContent(noticeTitle)
    await waitFor(() => expect(notice).toHaveFocus())
    expect(screen.getByText('其中一支之後補')).toBeInTheDocument()
    expect(screen.queryByText(refusedMessage)).not.toBeInTheDocument()
    expect(screen.getByLabelText('您的姓名')).toHaveValue('林小姐')

    fireEvent.click(screen.getByRole('button', { name: '我確認都收到了' }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(sent).toEqual(['old', 'new'].map((seen) => ({ name: '林小姐', signature: 'data:image/png;base64,c2ln', seen: [seen] })))
  })

  it('does not ask for a decision while the designer is changing the quote', async () => {
    stubCanvas()
    const quoteView = (status: 'sent' | 'superseded', fingerprint: string): ShareView => ({
      kind: 'quote',
      case: { name: '林宅', address: '', clientName: '林小姐' },
      fingerprint,
      quote: { id: 1, caseId: 1, version: 1, status, items: [], subtotal: 1000, discount: 0, total: 1000, terms: '', signed: false, validUntil: '', expired: false, sentAt: '2026-12-10T02:00:00Z', confirmedAt: null, confirmedBy: '', shareToken: '', createdAt: '2026-12-10T02:00:00Z' } as unknown as Quote,
      quoteRevision: status === 'superseded' ? {} : undefined,
    })
    openStalePage(quoteView('sent', 'old'), quoteView('superseded', 'new'), quoteView('superseded', 'new'), 'new')
    fireEvent.change(await screen.findByLabelText('您的姓名'), { target: { value: '林小姐' } })
    sign()
    fireEvent.click(screen.getByRole('button', { name: '我確認這份報價' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/^內容剛更新過，剛才沒有送出$/)
    expect(screen.getByText(/設計師正在修改這份報價，先不用簽/)).toBeInTheDocument()
  })

  it('takes the tick back off an item whose quantity or note changed', async () => {
    openStalePage(handoverView('', 'old', null), handoverView('少一支', 'new', null), handoverView('少一支', 'new', '2026-12-19T03:00:00Z'), 'new')
    fireEvent.click(await screen.findByRole('checkbox', { name: /大門鑰匙/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(noticeTitle)
    expect(screen.getByText('少一支')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /大門鑰匙/ })).not.toBeChecked()
  })

  it('shows the crew the new dates of a visit before they confirm it', async () => {
    const visit = (startsOn: string, fingerprint: string, confirmed = false): CrewScheduleShare => ({
      kind: 'crew_schedule',
      schedule: { crewName: '阿明', visits: [{ id: 7, trade: '水電', caseName: '林宅', address: '', startsOn, endsOn: startsOn, confirmed, rescheduling: false, crewToken: 'crew-a', workHours: '', offDays: [], fingerprint }] },
    })
    const sent = openStalePage(visit('2099-03-01', 'old'), visit('2099-03-08', 'new'), visit('2099-03-08', 'new', true), 'new')
    const card = await screen.findByRole('listitem', { name: '林宅 水電' })
    fireEvent.click(within(card).getByRole('button', { name: '確認會到' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(noticeTitle)
    expect(screen.getByRole('listitem', { name: '林宅 水電' })).toHaveTextContent('3/8')
    fireEvent.click(screen.getByRole('button', { name: '確認會到' }))
    expect(await screen.findByText('已確認進場')).toBeInTheDocument()
    expect(sent.map(({ seen }) => seen)).toEqual([['old'], ['new']])
  })

  it('shows the crew the new totals before they agree with the statement', async () => {
    const statement = (paidTotal: number, fingerprint: string): CrewStatementShare => ({
      kind: 'crew_statement',
      statement: { crewName: '阿明', paidTotal, unpaidTotal: 0, cases: [], claims: [], fingerprint },
      latestReply: null,
    })
    openStalePage(statement(30000, 'old'), statement(38000, 'new'), statement(38000, 'new'), 'new')
    fireEvent.click(await screen.findByRole('button', { name: '對帳無誤' }))
    fireEvent.click(screen.getByRole('button', { name: '送出對帳無誤' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(noticeTitle)
    expect(screen.getAllByText(/38,000/).length).toBeGreaterThan(0)
  })

  it('keeps a reply sent while the new content was still on its way', async () => {
    const visits = (firstDay: string, fingerprint: string, confirmed = false): CrewScheduleShare => ({
      kind: 'crew_schedule',
      schedule: {
        crewName: '阿明',
        visits: ['林宅', '陳宅'].map((caseName, index) => ({ id: index + 1, trade: '水電', caseName, address: '', startsOn: index === 0 ? firstDay : '2099-04-01', endsOn: index === 0 ? firstDay : '2099-04-01', confirmed: index === 1 && confirmed, rescheduling: false, crewToken: `crew-${index}`, workHours: '', offDays: [], fingerprint })),
      },
    })
    let arrive: () => void = () => undefined
    const late = new Promise<void>((done) => (arrive = done))
    let loads = 0
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method !== 'POST') {
          loads += 1
          return loads === 1 ? jsonResponse(visits('2099-03-01', 'old')) : late.then(() => jsonResponse(visits('2099-03-08', 'new')))
        }
        return String(input).includes('/visits/1/') ? jsonResponse({ error: 'content_changed', message: refusedMessage }, 409) : jsonResponse(visits('2099-03-08', 'new', true))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/s/abc']}>
        <Routes>
          <Route path="/s/:token" element={<SharePage />} />
        </Routes>
      </MemoryRouter>,
    )
    const confirm = (caseName: string) => within(screen.getByRole('listitem', { name: `${caseName} 水電` })).getByRole('button', { name: '確認會到' })
    await screen.findByRole('listitem', { name: '林宅 水電' })
    fireEvent.click(confirm('林宅'))
    await waitFor(() => expect(loads).toBe(2))
    fireEvent.click(confirm('陳宅'))
    expect(await screen.findByText('已確認進場')).toBeInTheDocument()
    arrive()
    await settleEffects()
    expect(screen.getByText('已確認進場')).toBeInTheDocument()
  })

  it('says to reload when the new content cannot be fetched', async () => {
    stubCanvas()
    openStalePage(handoverView('', 'old', '2026-12-19T03:00:00Z'), handoverView('', 'new', null), handoverView('', 'new', null), 'new')
    fireEvent.change(await screen.findByLabelText('您的姓名'), { target: { value: '林小姐' } })
    sign()
    const post = vi.mocked(fetch).getMockImplementation()
    vi.mocked(fetch).mockImplementation((input, init) => (init?.method === 'POST' && post ? post(input, init) : jsonResponse({ error: 'internal', message: '系統忙線中' }, 500)))
    fireEvent.click(screen.getByRole('button', { name: '我確認都收到了' }))
    expect(await screen.findByText(refusedMessage)).toBeInTheDocument()
  })
})
