import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { stubScreenWidth } from '../test/wideScreen.ts'
import { afterEach, describe, expect, it, vi } from 'vitest'
import OutletsPage from './OutletsPage.tsx'

const outlet = { id: 1, space: '客廳', kind: '雙插', quantity: 3, heightCm: 30, purpose: '', note: '', clientNote: '', needsReview: false }
const list = { outlets: [outlet], awaiting: false, confirmations: [], shareToken: '', sentAt: null, rooms: [] }
const electrician = { id: 4, caseId: 7, caseName: '陳宅', trade: '水電', crewName: '阿明', startsOn: '2099-12-28', endsOn: '2099-12-28', datesSeenAt: '2026-12-01T02:00:00Z', doneAt: null, contentChange: { outlets: { before: [{ ...outlet, quantity: 2 }], after: [outlet] } } }

const drawing = { documentId: 9, groupId: 3, title: '水電圖', version: 1, pins: 2 }
const spots = { drawings: [drawing], spots: [{ kind: 'outlet', itemId: 1, groupId: 3, pinId: 5 }], unplaced: 0 }
const plan = {
  ...drawing,
  contentType: 'image/png',
  image: 'a',
  page: 1,
  signed: false,
  marks: [{ id: 5, number: 1, kind: 'outlet', itemId: 1, x: 0.5, y: 0.5 }, { id: 6, number: 2, kind: 'cabinet', itemId: 8, x: 0.2, y: 0.2 }],
  items: [],
  elsewhere: [],
  drawings: [drawing],
}

function showPage(schedule: object[], shown: object = list, clientTodos: object[] = []) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const body = init?.method === 'POST' ? { token: 'tok', work: { items: [] } } : url.endsWith('/plan-spots') ? spots : url.endsWith('/drawings/3/plan') ? plan : url.includes('/outlets') ? shown : url.endsWith('/client-todos') ? clientTodos : url.endsWith('/schedule') ? schedule : url.endsWith('/cases/7') ? { id: 7, name: '陳宅', clientName: '' } : []
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={['/cases/7/outlets']}>
      <Routes>
        <Route path="/cases/:caseId/outlets" element={<OutletsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('OutletsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('offers to tell the electrician who has seen an older list', async () => {
    showPage([electrician, { ...electrician, id: 5, trade: '油漆', contentChange: undefined }])
    expect(await screen.findByText('水電 阿明：改了開關插座，師傅還沒看過')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^LINE 告訴師傅：水電/ }))
    expect(await screen.findByText('開關插座改了，告訴師傅')).toBeInTheDocument()
    expect(decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')).toContain('・開關插座：「客廳：雙插」數量 2 改成 3')
    expect(screen.queryByRole('button', { name: /^LINE 告訴師傅：水電/ })).toBeNull()
  })

  it('asks per crew when two electricians have seen an older list', async () => {
    showPage([electrician, { ...electrician, id: 6, crewName: '阿強' }])
    fireEvent.click(await screen.findByRole('button', { name: /^水電 阿強：改了開關插座，師傅還沒看過/ }))
    expect(await screen.findByText('開關插座改了，告訴師傅')).toBeInTheDocument()
    expect(decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')).toContain('阿強師傅您好')
    expect(screen.queryByRole('button', { name: /阿強/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'LINE 告訴師傅：水電 阿明改了什麼' })).toBeInTheDocument()
  })

  it('says what is not sent yet and sends it with one button', async () => {
    const confirmed = { version: 1, lines: [{ ...outlet, quantity: 2 }], confirmedBy: '王太太', confirmedAt: '2026-12-20T02:00:00Z' }
    showPage([], { ...list, awaiting: true, unsent: true, sentLines: [{ ...outlet, quantity: 2 }], confirmations: [confirmed], shareToken: 'tok' })
    const status = await screen.findByRole('region', { name: '確認狀態' })
    expect(status).toHaveTextContent('有修改還沒傳')
    expect(status).toHaveTextContent('業主的連結還是上次傳的內容')
    expect(status).toHaveTextContent('數量 2 改成 3')
    expect(screen.getByRole('button', { name: '把修改傳給業主' })).toBeInTheDocument()
  })

  it('leads with the electrician working from the old list and keeps the rest one line each', async () => {
    const confirmed = { version: 2, lines: [{ ...outlet, quantity: 2 }], confirmedBy: '王太太', confirmedAt: '2026-12-20T02:00:00Z' }
    const changed = { ...outlet, needsReview: true, heightCm: null }
    showPage([electrician], { ...list, outlets: [changed], awaiting: true, sentAt: '2026-12-21T02:00:00Z', confirmations: [confirmed], shareToken: 'tok' }, [{ kind: 'outlets', token: 'tok', waitingDays: 42, lastRemindedAt: '2026-12-22T02:00:00Z', remindCount: 1 }])
    const lead = await screen.findByRole('region', { name: /^水電 阿明：改了開關插座/ })
    expect(lead.nextElementSibling).toHaveTextContent('業主補充或寫了備註，1 項還沒看過')
    const remind = screen.getByText('已等業主 42 天，還沒確認改的 1 項')
    expect(remind.parentElement).not.toHaveAttribute('open')
    expect(remind.parentElement).toHaveTextContent('上次提醒 12/22・共 1 次')
    expect(remind.parentElement).toHaveTextContent('數量 2 改成 3')
    expect(within(lead).getByRole('button', { name: /^LINE 告訴師傅/ })).toHaveClass('button--primary')
    expect(document.querySelectorAll('.button--line')).toHaveLength(0)
    expect(document.querySelectorAll('.notice-lead')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '1 項高度未定' }))
    expect(screen.getByRole('button', { name: /雙插/, expanded: true })).toBeInTheDocument()
  })

  it('folds what changed behind a count while the client has not had long to answer', async () => {
    const confirmed = { version: 2, lines: [{ ...outlet, quantity: 2 }], confirmedBy: '王太太', confirmedAt: '2026-12-20T02:00:00Z' }
    showPage([], { ...list, awaiting: true, sentAt: '2026-12-21T02:00:00Z', confirmations: [confirmed], shareToken: 'tok' })
    const folded = (await screen.findByText('第 2 版確認後改了 1 項，等業主再確認')).parentElement
    expect(folded).toHaveTextContent('數量 2 改成 3')
    expect(folded).not.toHaveAttribute('open')
    expect(document.querySelector('.notice-lead')).toBeNull()
  })

  it('leads with the reminder in green when nobody works from an old list', async () => {
    showPage([], { ...list, awaiting: true, sentAt: '2026-12-01T02:00:00Z', shareToken: 'tok' }, [{ kind: 'outlets', token: 'tok', waitingDays: 8 }])
    const lead = await screen.findByRole('region', { name: '已等業主 8 天，還沒確認開關插座表' })
    expect(within(lead).getByRole('link', { name: 'LINE 提醒業主' })).toHaveClass('button--line')
    expect(screen.getByRole('button', { name: '再傳一次給業主' })).toHaveClass('button--secondary')
  })

  it('sends the designer to the schedule when the electrician had already finished', async () => {
    showPage([{ ...electrician, doneAt: '2026-12-20T02:00:00Z', contentChange: undefined, doneChange: electrician.contentChange }])
    expect(await screen.findByText(/^水電 阿明已回報完工/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '去排程請他補做' })).toHaveAttribute('href', '/cases/7?tab=schedule#schedule-4')
  })

  it('asks about a height typed in millimetres before saving', async () => {
    showPage([])
    fireEvent.click(await screen.findByRole('button', { name: /雙插/ }))
    const height = screen.getByLabelText('離地高度（cm，從完成的地板量）')
    const saves = () => vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'PUT')
    fireEvent.change(height, { target: { value: '1100' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(screen.getByText('離地高度寫 1100：是不是 110 公分？')).toBeInTheDocument()
    expect(saves()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: '改成 110 公分' }))
    expect(height).toHaveValue('110')
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(saves()).toHaveLength(1))
  })

  it('calls circuits the air conditioners need missing, not different, while the list is empty', async () => {
    showPage([], { ...list, outlets: [], airconCircuits: [{ space: '主臥', quantity: 1 }, { space: '客廳', quantity: 2 }] })
    expect(await screen.findByText('冷氣要 3 迴專用迴路，還沒列進來')).toBeInTheDocument()
    expect(screen.queryByText(/不一樣/)).toBeNull()
    expect(screen.getByRole('button', { name: '補進開關插座表' })).toBeInTheDocument()
  })

  it('says nothing when no crew has seen an older list', async () => {
    showPage([{ ...electrician, contentChange: undefined }])
    expect(await screen.findByRole('button', { name: /雙插/ })).toBeInTheDocument()
    expect(screen.queryByText(/師傅還沒看過/)).toBeNull()
    expect(screen.queryByRole('button', { name: /^LINE 告訴師傅：水電/ })).toBeNull()
  })

  it('shows the drawing with only the outlets on it beside the list on a laptop, and not on a phone', async () => {
    const resize = stubScreenWidth(1280)
    showPage([])
    const beside = await screen.findByRole('region', { name: '水電圖上的位置' })
    expect(within(beside).getByRole('application', { name: /1 個圖釘/ })).toBeInTheDocument()
    expect(within(beside).getByRole('link', { name: '改圖釘' })).toHaveAttribute('href', '/cases/7/drawings/3/pins')
    resize(800)
    expect(screen.queryByRole('region', { name: '水電圖上的位置' })).toBeNull()
  })
})
