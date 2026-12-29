import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChangeOrder, CrewScheduleShare, CrewStatementShare, PunchItem, Quote, ShareView } from '../api/types.ts'
import SharePage from './SharePage.tsx'
import { heldServer } from '../test/heldServer.ts'

const quote: Quote = {
  id: 1,
  caseId: 1,
  version: 1,
  status: 'sent',
  subtotal: 162500,
  discount: 0,
  total: 162500,
  items: [
    { trade: '木作', name: '天花板', unit: '坪', quantityMilli: 32500, unitPrice: 3800, brandModel: '', note: '', amount: 123500 },
    { trade: '油漆', name: '全室乳膠漆', unit: '坪', quantityMilli: 32500, unitPrice: 1200, brandModel: '', note: '', amount: 39000 },
  ],
  sentAt: '2026-12-03T02:00:00Z',
  confirmedAt: null,
  confirmedBy: '',
  shareToken: 'abc',
  createdAt: '2026-12-01T00:00:00Z',
  terms: '本報價未含 5% 營業稅',
  signed: false,
  validUntil: '',
  expired: false,
}

const sentView: ShareView = { kind: 'quote', case: { name: '王先生 信義區住宅', address: '', clientName: '王先生' }, quote }

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function renderShare(place = '') {
  render(
    <MemoryRouter initialEntries={[`/s/abc${place}`]}>
      <Routes>
        <Route path="/s/:token" element={<SharePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SharePage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    localStorage.clear()
  })

  it('drops the old document while the linked one is still loading', async () => {
    const old: ShareView = {
      ...sentView,
      kind: 'proposal',
      quote: undefined,
      proposal: {
        id: 1, caseId: 1, groupId: 1, version: 1, title: '舊提案', status: 'sent', createdAt: '', updatedAt: '', sentAt: '2026-12-20T01:00:00Z',
        confirmedAt: null, confirmedBy: '', askedAt: null, askedBy: '', comment: '', superseded: true, latestVersion: 2, latestToken: 'new', options: [],
      },
    }
    vi.stubGlobal('fetch', vi.fn((url: string) => (url.endsWith('/share/new') ? new Promise(() => undefined) : Promise.resolve(jsonResponse(old)))))
    renderShare()
    fireEvent.click(await screen.findByRole('link', { name: '看第 2 版' }))
    expect(screen.queryByText('舊提案')).not.toBeInTheDocument()
    expect(screen.getByText('載入中…')).toBeInTheDocument()
  })

  it('says on every page of the sample case that it is made up', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ ...sentView, case: { ...sentView.case, sample: true } }))))
    renderShare()
    expect(await screen.findByText('範例，內容都是虛構的')).toBeInTheDocument()
  })

  it('lets the client confirm a quote with their name and handwritten signature', async () => {
    const context = { scale: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn() }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,c2ln')
    const confirmed: ShareView = {
      ...sentView,
      quote: { ...quote, status: 'confirmed', confirmedBy: '王大明', confirmedAt: '2026-12-02T03:00:00Z', signed: true },
    }
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/confirm')) {
        expect(JSON.parse(String(init?.body))).toEqual({ name: '王大明', signature: 'data:image/png;base64,c2ln', seen: [] })
        return Promise.resolve(jsonResponse(confirmed))
      }
      return Promise.resolve(jsonResponse(sentView))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderShare()

    expect(await screen.findByRole('row', { name: '合計 NT$ 162,500' })).toBeInTheDocument()
    expect(screen.getByText('本報價未含 5% 營業稅')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '我確認這份報價' }))
    expect(await screen.findByText('請輸入您的姓名')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王大明' } })
    fireEvent.click(screen.getByRole('button', { name: '我確認這份報價' }))
    expect(await screen.findByText('請在框內簽名', { selector: '.error-text' })).toBeInTheDocument()

    const pad = screen.getByRole('img', { name: '簽名區' })
    fireEvent.pointerDown(pad, { pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(pad, { pointerId: 1, clientX: 40, clientY: 20 })
    fireEvent.pointerUp(pad, { pointerId: 1 })
    fireEvent.click(screen.getByRole('button', { name: '我確認這份報價' }))
    expect(await screen.findByText(/王大明 已於/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '王大明 的簽名' })).toHaveAttribute('src', '/api/share/abc/signature')
    expect(localStorage.getItem('shareSignerName:王先生 信義區住宅|')).toBe('王大明')
    vi.restoreAllMocks()
  })

  it('shows how long the quote is valid and blocks signing once it expired', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ ...sentView, quote: { ...quote, validUntil: '2026-12-31' } }))))
    renderShare()
    expect(await screen.findByText('報價有效至 2026/12/31')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '我確認這份報價' })).toBeInTheDocument()
    cleanup()

    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ ...sentView, quote: { ...quote, validUntil: '2026-12-31', expired: true } }))))
    renderShare()
    expect(await screen.findByText(/報價有效至 2026\/12\/31，已經過期，更新後才能簽/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '我確認這份報價' })).toBeNull()
  })

  it('prefills the name this device typed before for the same case', async () => {
    localStorage.setItem('shareSignerName:王先生 信義區住宅|', '王大明')
    localStorage.setItem('shareSignerName:別的案子|', '李小姐')
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(sentView))))
    renderShare()

    expect(await screen.findByLabelText('您的姓名')).toHaveValue('王大明')
  })

  it('lets the client report a repair after acceptance', async () => {
    const progress: NonNullable<ShareView['progress']> = {
      siteLogs: [],
      changeOrders: [],
      payments: [],
      money: { contractReady: false, construction: { lines: [], total: 0, paid: 0, remaining: 0 }, retentionHeld: 0, designFees: { lines: [], total: 0, paid: 0, remaining: 0 }, advances: { lines: [], total: 0, paid: 0, remaining: 0 }, paidTotal: 0, remainingTotal: 0 },
      summary: {
        confirmedQuoteTotal: 0,
        approvedChangeTotal: 0,
        pendingChangeTotal: 0,
        contractTotal: 0,
        changeOrderPercent: 0,
        changeOrderWarning: false,
        paidTotal: 0,
        overduePaymentsCount: 0,
        signedDocumentsCount: 0,
        openPunchItems: 0,
        pendingSelections: 0,
        quoteWaitingDays: null,
      },
      upcoming: [],
      schedule: [],
      selections: [],
      finishChanges: [],
      canRepair: true,
      documents: [],
      designFees: [],
      repairs: [],
      canRequest: false,
      requests: [],
      todos: [],
      warranty: null,
    }
    const view: ShareView = { kind: 'progress', case: sentView.case, progress }
    const reported: ShareView = {
      ...view,
      progress: {
        ...progress,
        repairs: [
          {
            id: 1,
            caseId: 1,
            location: '主浴',
            description: '洗手台下方漏水',
            reporter: '王先生',
            status: 'open',
            createdAt: '2026-12-10T02:00:00Z',
            handledAt: null,
            photoIds: [],
          },
        ],
      },
    }
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/repairs')) {
        expect(JSON.parse(String(init?.body))).toEqual({ location: '主浴', description: '洗手台下方漏水', name: '王先生', photoIds: [] })
        return Promise.resolve(jsonResponse(reported, 201))
      }
      return Promise.resolve(jsonResponse(view))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderShare()

    fireEvent.click(await screen.findByRole('button', { name: '我要報修' }))
    fireEvent.click(screen.getByRole('button', { name: '送出報修' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('請說明要修理的狀況')
    fireEvent.change(screen.getByLabelText('位置（選填）'), { target: { value: '主浴' } })
    fireEvent.change(screen.getByLabelText('發生什麼狀況'), { target: { value: '洗手台下方漏水' } })
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王先生' } })
    fireEvent.click(screen.getByRole('button', { name: '送出報修' }))
    expect(await screen.findByText('已收到')).toBeInTheDocument()
    expect(screen.queryByText('處理中')).not.toBeInTheDocument()
    expect(screen.getByText('洗手台下方漏水')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '送出報修' })).not.toBeInTheDocument()
  })

  it('lets the client ask for a change during construction and shows the outcome', async () => {
    const progress: NonNullable<ShareView['progress']> = {
      siteLogs: [],
      changeOrders: [],
      payments: [],
      money: { contractReady: false, construction: { lines: [], total: 0, paid: 0, remaining: 0 }, retentionHeld: 0, designFees: { lines: [], total: 0, paid: 0, remaining: 0 }, advances: { lines: [], total: 0, paid: 0, remaining: 0 }, paidTotal: 0, remainingTotal: 0 },
      summary: {
        confirmedQuoteTotal: 0,
        approvedChangeTotal: 0,
        pendingChangeTotal: 0,
        contractTotal: 0,
        changeOrderPercent: 0,
        changeOrderWarning: false,
        paidTotal: 0,
        overduePaymentsCount: 0,
        signedDocumentsCount: 0,
        openPunchItems: 0,
        pendingSelections: 0,
        quoteWaitingDays: null,
      },
      upcoming: [],
      schedule: [],
      selections: [],
      finishChanges: [],
      canRepair: false,
      documents: [],
      designFees: [],
      repairs: [],
      canRequest: true,
      requests: [],
      todos: [],
      warranty: null,
    }
    const base = { caseId: 1, requester: '王太太', reply: '', createdAt: '2026-12-10T02:00:00Z', resolvedAt: null, photoIds: [] }
    const order = { id: 9, number: 2, title: '主臥', status: 'sent', total: 3000, shareToken: 'co-token' } as ChangeOrder
    const approved = { id: 10, number: 3, title: '玄關', status: 'approved', total: 2000, shareToken: 'co-approved' } as ChangeOrder
    const submitted: ShareView = {
      kind: 'progress',
      case: sentView.case,
      progress: {
        ...progress,
        changeOrders: [order, approved],
        requests: [
          { ...base, id: 4, location: '玄關', description: '加掛勾', status: 'converted', changeOrderId: 10 },
          { ...base, id: 3, location: '', description: '鞋櫃改到頂', status: 'received', changeOrderId: null },
          { ...base, id: 2, location: '主臥', description: '加插座', status: 'converted', changeOrderId: 9 },
          { ...base, id: 1, location: '', description: '天花板降低', status: 'declined', changeOrderId: null, reply: '樑下高度不夠' },
        ],
      },
    }
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/requests')) {
        expect(JSON.parse(String(init?.body))).toEqual({ location: '', description: '鞋櫃改到頂', name: '王太太', photoIds: [] })
        return Promise.resolve(jsonResponse(submitted, 201))
      }
      return Promise.resolve(jsonResponse({ kind: 'progress', case: sentView.case, progress }))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderShare()

    fireEvent.click(await screen.findByRole('button', { name: '提問或調整' }))
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('請寫下想問或想調整的地方')
    fireEvent.change(screen.getByLabelText('想問或想調整什麼'), { target: { value: '鞋櫃改到頂' } })
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王太太' } })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    expect(await screen.findByText('設計師已收到，會再跟您確認。')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '查看並簽認變更單 #2' })).toHaveAttribute('href', '/s/co-token')
    expect(screen.getByText('等您簽認')).toBeInTheDocument()
    expect(screen.getAllByText('您已同意')).toHaveLength(2)
    expect(screen.getByRole('link', { name: '查看變更單 #3' })).toHaveAttribute('href', '/s/co-approved')
    expect(screen.getByText('設計師回覆：樑下高度不夠')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '送給設計師' })).not.toBeInTheDocument()
  })

  it('links a bill once, from 待您處理, and not again from the amount due', async () => {
    const empty = { lines: [], total: 0, paid: 0, remaining: 0 }
    const progress: NonNullable<ShareView['progress']> = {
      siteLogs: [],
      changeOrders: [],
      payments: [],
      summary: {
        confirmedQuoteTotal: 500000,
        approvedChangeTotal: 0,
        pendingChangeTotal: 0,
        contractTotal: 500000,
        changeOrderPercent: 0,
        changeOrderWarning: false,
        paidTotal: 0,
        overduePaymentsCount: 0,
        signedDocumentsCount: 0,
        openPunchItems: 0,
        pendingSelections: 0,
        quoteWaitingDays: null,
      },
      money: {
        contractReady: true,
        construction: { lines: [{ name: '第 2 期', amount: 144740, status: 'requested', dueOn: '2099-12-18', token: 'pay-2' }], total: 500000, paid: 0, remaining: 500000 },
        retentionHeld: 0,
        designFees: empty,
        advances: empty,
        paidTotal: 0,
        remainingTotal: 500000,
      },
      upcoming: [],
      schedule: [],
      selections: [],
      finishChanges: [],
      canRepair: false,
      documents: [],
      designFees: [],
      repairs: [],
      canRequest: false,
      requests: [],
      todos: [{ kind: 'payment', title: '第 2 期', amount: 144740, dueOn: '2099-12-18', overdue: false, token: 'pay-2' }],
      warranty: null,
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ kind: 'progress', case: sentView.case, progress }))))
    renderShare()

    expect(within(await screen.findByRole('region', { name: '待您處理' })).getByRole('link')).toHaveAttribute('href', '/s/pay-2')
    expect(screen.queryByRole('link', { name: /這次要付/ })).toBeNull()
    const due = screen.getByRole('region', { name: '這次要付' })
    expect(due.querySelector('.money-due__amount')).toHaveTextContent('144,740')
    expect(within(due).getByText('請在 2099/12/18 前付款')).toBeInTheDocument()
    expect(within(due).queryByRole('link')).not.toBeInTheDocument()
  })

  it('shows a crew statement with paid dates, unpaid items and totals', async () => {
    const statement: CrewStatementShare = {
      kind: 'crew_statement',
      studio: { name: '木與光設計', phone: '02-1234-5678', lineId: '', taxId: '', address: '', bankName: '', bankAccount: '', accountName: '', targetMarginPercent: 0 },
      statement: {
        crewName: '阿明',
        paidTotal: 30000,
        unpaidTotal: 18000,
        cases: [
          {
            caseName: '林宅',
            paid: 30000,
            unpaid: 18000,
            entries: [
              { spentOn: '2026-11-28', trade: '水電', note: '追加', amount: 6000, paid: false, paidOn: '', claimedOn: '2026-11-27', expectedPayOn: '', dueOn: '2026-12-09' },
              { spentOn: '2026-11-25', trade: '水電', note: '尾款', amount: 12000, paid: false, paidOn: '', claimedOn: '2026-11-24', expectedPayOn: '2026-12-20', dueOn: '2026-12-20' },
              { spentOn: '2026-11-10', trade: '水電', note: '第一期', amount: 30000, paid: true, paidOn: '2026-11-12', claimedOn: '', expectedPayOn: '' },
            ],
          },
        ],
        claims: [
          { caseName: '王宅', claimedOn: '2026-12-10', amount: 5000, description: '追加插座', status: 'pending', returnReason: '', resubmitted: false },
          { caseName: '林宅', claimedOn: '2026-12-01', amount: 800, description: '材料代墊', status: 'returned', returnReason: '已含在第一期', resubmitted: false },
          { caseName: '林宅', claimedOn: '2026-11-28', amount: 3600, description: '配管第一期', status: 'returned', returnReason: '請扣掉材料', resubmitted: true },
        ],
      },
      latestReply: null,
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(statement))))
    renderShare()
    expect(await screen.findByRole('heading', { name: '阿明' })).toBeInTheDocument()
    expect(screen.getByText(/木與光設計・/)).toHaveTextContent('木與光設計・師傅對帳單')
    const totals = screen.getByLabelText('合計')
    expect(within(totals).getByText('NT$ 30,000')).toBeInTheDocument()
    expect(within(totals).getByText('NT$ 18,000')).toBeInTheDocument()
    const lin = screen.getByRole('region', { name: '林宅' })
    expect(within(lin).getByText('水電・尾款')).toBeInTheDocument()
    expect(within(lin).getAllByText('未付')).toHaveLength(2)
    expect(within(lin).getByText('預計 12/20 匯款')).toBeInTheDocument()
    expect(within(lin).getByText('預計 12/9 匯款')).toBeInTheDocument()
    expect(within(lin).getAllByText(/預計/)).toHaveLength(2)
    expect(within(lin).getByText('已付・2026/11/12')).toBeInTheDocument()
    expect(within(lin).getByText(/您的請款 11\/24/)).toBeInTheDocument()
    expect(within(lin).getAllByText(/您的請款/)).toHaveLength(2)
    const claims = screen.getByRole('region', { name: '您送出的請款' })
    expect(within(claims).getByText('1 筆核對中')).toBeInTheDocument()
    expect(within(claims).getByText('待核對')).toBeInTheDocument()
    expect(within(claims).getByText('請款 12/10')).toBeInTheDocument()
    expect(within(claims).getByText('退回原因：已含在第一期')).toBeInTheDocument()
    expect(within(claims).getAllByText('退回')).toHaveLength(1)
    expect(within(claims).getByText('已重送')).toBeInTheDocument()
    expect(within(claims).getByText('原本退回：請扣掉材料。您已修改後重送，見上方待核對。')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '02-1234-5678' })).toHaveAttribute('href', 'tel:0212345678')
  })

  it('tells the crew when the statement has no payments yet', async () => {
    const statement: CrewStatementShare = { kind: 'crew_statement', statement: { crewName: '老李', paidTotal: 0, unpaidTotal: 0, cases: [], claims: [] }, latestReply: null }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(statement))))
    renderShare()
    expect(await screen.findByText('目前還沒有款項紀錄。')).toBeInTheDocument()
    expect(screen.getByText('師傅對帳單')).toBeInTheDocument()
  })

  it('lists the crew schedule across cases with links and a calendar subscription', async () => {
    const schedule: CrewScheduleShare = {
      kind: 'crew_schedule',
      studio: { name: '木與光設計', phone: '02-1234-5678', lineId: '', taxId: '', address: '', bankName: '', bankAccount: '', accountName: '', targetMarginPercent: 0 },
      schedule: {
        crewName: '阿明',
        visits: [
          { id: 1, trade: '拆除', caseName: '林宅', address: '台北市信義路 99 號', startsOn: '2000-01-01', endsOn: '2999-01-02', confirmed: true, rescheduling: false, crewToken: 'crew-a' },
          { id: 2, trade: '油漆', caseName: '王宅', address: '', startsOn: '2999-03-04', endsOn: '2999-03-04', confirmed: false, rescheduling: false, crewToken: '' },
        ],
      },
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(schedule))))
    renderShare()
    expect(await screen.findByRole('heading', { name: '阿明' })).toBeInTheDocument()
    expect(screen.getByText(/木與光設計・/)).toHaveTextContent('木與光設計・我的行程')
    const lin = screen.getByRole('listitem', { name: '林宅 拆除' })
    expect(within(lin).getByText('進行中')).toBeInTheDocument()
    expect(within(lin).getByText('已確認進場')).toBeInTheDocument()
    expect(within(lin).getByRole('link', { name: '打開進場連結' })).toHaveAttribute('href', '/s/crew-a')
    expect(within(lin).getByRole('link', { name: '導航' }).getAttribute('href')).toContain(encodeURIComponent('台北市信義路 99 號'))
    const wang = screen.getByRole('listitem', { name: '王宅 油漆' })
    expect(within(wang).getByText('還沒確認')).toBeInTheDocument()
    expect(within(wang).queryByText('進行中')).toBeNull()
    expect(within(wang).queryByRole('link')).toBeNull()
    expect(within(wang).getByText(/設計師還沒傳進場連結/)).toBeInTheDocument()
    expect(within(wang).getByText('3/4（一）')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '加到手機行事曆（自動更新）' }).getAttribute('href')).toMatch(/^webcal:\/\/.+\/api\/share\/abc\/schedule\.ics$/)
    expect(screen.queryByRole('button', { name: '確認會到' })).toBeNull()
  })

  it('lets the crew confirm a sent visit straight from the schedule', async () => {
    const visit = { trade: '水電', caseName: '林宅', address: '', startsOn: '2999-01-01', endsOn: '2999-01-02', confirmed: false, rescheduling: false, crewToken: 'crew-a' }
    const schedule: CrewScheduleShare = {
      kind: 'crew_schedule',
      schedule: {
        crewName: '阿明',
        visits: [
          { ...visit, id: 7 },
          { ...visit, id: 8, trade: '冷氣', rescheduling: true, crewToken: 'crew-b' },
        ],
      },
    }
    const posted: { url: string; body: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push({ url: String(input), body: JSON.parse(String(init.body)) })
          return Promise.resolve(jsonResponse({ ...schedule, schedule: { ...schedule.schedule, visits: [{ ...visit, id: 7, confirmed: true }, schedule.schedule.visits[1]] } }))
        }
        return Promise.resolve(jsonResponse(schedule))
      }),
    )
    renderShare()
    const card = await screen.findByRole('listitem', { name: '林宅 水電' })
    expect(within(screen.getByRole('listitem', { name: '林宅 冷氣' })).queryByRole('button', { name: '確認會到' })).toBeNull()
    expect(within(card).getByText(/會以「阿明」確認/)).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: '確認會到' }))
    expect(await within(card).findByText('已確認進場')).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: '確認會到' })).toBeNull()
    expect(posted).toEqual([{ url: '/api/share/abc/visits/7/confirm', body: { name: '阿明', seen: [] } }])
  })

  it('tells the crew when nothing is scheduled', async () => {
    const schedule: CrewScheduleShare = { kind: 'crew_schedule', schedule: { crewName: '老李', visits: [] } }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(schedule))))
    renderShare()
    expect(await screen.findByText('目前沒有排定的進場，有新的會出現在這裡。')).toBeInTheDocument()
  })

  it('shows a stop notice banner at the top of the crew schedule', async () => {
    const schedule: CrewScheduleShare = {
      kind: 'crew_schedule',
      schedule: { crewName: '老李', visits: [] },
      stopNotices: [{ title: '春節停工公告', startsOn: '2099-02-05', endsOn: '2099-02-14', message: '期間不要進場', caseNames: ['林宅'] }],
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(schedule))))
    renderShare()
    const banner = await screen.findByRole('status', { name: '春節停工公告' })
    expect(banner).toHaveTextContent('影響案件：林宅')
  })

  it('lets the crew reply to the statement with a question', async () => {
    const statement: CrewStatementShare = {
      kind: 'crew_statement',
      statement: { crewName: '阿明', paidTotal: 30000, unpaidTotal: 12000, cases: [], claims: [] },
      latestReply: null,
    }
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return Promise.resolve(
            jsonResponse({ ...statement, latestReply: { status: 'question', note: '尾款少算 500', by: '明哥', repliedAt: '2026-12-10T06:10:00Z', paidTotal: 30000, unpaidTotal: 12000 } }, 201),
          )
        }
        return Promise.resolve(jsonResponse(statement))
      }),
    )
    renderShare()
    fireEvent.click(await screen.findByRole('button', { name: '有疑問' }))
    const form = screen.getByRole('form', { name: '回覆有疑問' })
    fireEvent.click(within(form).getByRole('button', { name: '送出疑問' }))
    expect(within(form).getByText('請寫哪裡有疑問')).toBeInTheDocument()
    expect(within(form).getByLabelText('您的姓名')).toHaveValue('阿明')
    fireEvent.change(within(form).getByLabelText('疑問說明'), { target: { value: ' 尾款少算 500 ' } })
    fireEvent.change(within(form).getByLabelText('您的姓名'), { target: { value: '明哥' } })
    fireEvent.click(within(form).getByRole('button', { name: '送出疑問' }))
    const reply = await screen.findByRole('status')
    expect(reply).toHaveTextContent('明哥 12/10 14:10 回覆：有疑問')
    expect(reply).toHaveTextContent('尾款少算 500')
    expect(reply).toHaveTextContent('回覆時已付 NT$ 30,000・未付 NT$ 12,000')
    expect(posted).toEqual([{ status: 'question', note: '尾款少算 500', name: '明哥', seen: [] }])
  })

  it('lets the crew confirm the statement is correct', async () => {
    const statement: CrewStatementShare = {
      kind: 'crew_statement',
      statement: { crewName: '阿明', paidTotal: 30000, unpaidTotal: 0, cases: [], claims: [] },
      latestReply: { status: 'question', note: '舊問題', by: '阿明', repliedAt: '2026-12-01T06:10:00Z', paidTotal: 20000, unpaidTotal: 10000 },
    }
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({ ...statement, latestReply: { status: 'ok', note: '', by: '阿明', repliedAt: '2026-12-10T06:10:00Z', paidTotal: 30000, unpaidTotal: 0 } }, 201))
        }
        return Promise.resolve(jsonResponse(statement))
      }),
    )
    renderShare()
    expect(await screen.findByText('舊問題')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '對帳無誤' }))
    fireEvent.click(screen.getByRole('button', { name: '送出對帳無誤' }))
    await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('阿明 12/10 14:10 回覆：對帳無誤'))
    expect(posted).toEqual([{ status: 'ok', note: '', name: '阿明', seen: [] }])
    expect(screen.queryByRole('button', { name: '對帳無誤' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '修改回覆' }))
    expect(screen.getByRole('button', { name: '有疑問' })).toBeInTheDocument()
  })

  it('explains an expired link', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ error: 'link_not_found', message: '連結已失效，請向設計師索取新連結' }, 404)),
    )
    renderShare()
    expect(await screen.findByText('連結已失效，請向設計師索取新連結')).toBeInTheDocument()
  })

  it('shows who to contact when a withdrawn quote was replaced', async () => {
    const message = '這是舊的報價連結，設計師已更新並重新傳送，請打開 LINE 對話裡最新的報價連結。'
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ error: 'link_not_found', message, studio: { name: '林設計', phone: '02-2555-0000', lineId: 'linstudio' } }, 404)),
    )
    renderShare()
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByRole('heading', { name: '這個連結已停用' })).toBeInTheDocument()
    const contact = screen.getByRole('contentinfo', { name: '設計師聯絡資料' })
    expect(contact).toHaveTextContent('林設計')
    expect(within(contact).getByRole('link', { name: '02-2555-0000' })).toHaveAttribute('href', 'tel:0225550000')
    expect(contact).toHaveTextContent('linstudio')
  })

  it('only offers acceptance sign-off once every punch item is fixed', async () => {
    const item: PunchItem = {
      id: 1,
      caseId: 1,
      location: '主臥',
      trade: '油漆',
      description: '天花板裂縫',
      photoIds: [],
      status: 'open',
      createdAt: '2026-12-01T00:00:00Z',
      fixedAt: null,
    }
    const openView: ShareView = {
      kind: 'acceptance',
      case: sentView.case,
      acceptance: { items: [item], acceptedAt: null, acceptedBy: '', signed: false },
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(openView))))
    renderShare()

    expect(await screen.findByText('還有 1 項待改善，全部完成後可以在這裡簽認驗收。')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '我確認驗收完成' })).not.toBeInTheDocument()
  })

  it('shows the acceptance form when nothing is left to fix', async () => {
    const view: ShareView = { kind: 'acceptance', case: sentView.case, acceptance: { items: [], acceptedAt: null, acceptedBy: '', signed: false } }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(view))))
    renderShare()

    expect(await screen.findByRole('button', { name: '我確認驗收完成' })).toBeInTheDocument()
  })

  it.each([
    ['working', '工程還在進行，全部完成後可以在這裡簽認驗收。'],
    ['not_started', '還沒開工，全部完成後可以在這裡簽認驗收。'],
  ] as const)('shows only the progress while the work is %s', async (unfinished, words) => {
    const view: ShareView = { kind: 'acceptance', case: sentView.case, acceptance: { items: [], acceptedAt: null, acceptedBy: '', signed: false, unfinished } }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(view))))
    renderShare()

    expect(await screen.findByText(words)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '我確認驗收完成' })).not.toBeInTheDocument()
  })

  it('asks for a new signature after the designer cancelled the last one', async () => {
    const view: ShareView = { kind: 'acceptance', case: sentView.case, acceptance: { items: [], acceptedAt: null, acceptedBy: '', signed: false, cancelledAt: '2026-12-25T02:00:00Z' } }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(view))))
    renderShare()

    expect(await screen.findByText(/^您先前的驗收簽名已在 .+ 取消，全部完成後請再簽一次。$/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '我確認驗收完成' })).toBeInTheDocument()
  })

  it('tells the client what happens after signing acceptance', async () => {
    const acceptance = { items: [], acceptedAt: '2026-12-20T02:00:00Z', acceptedBy: '王小姐', signed: false, warrantyEndsOn: '2027-12-20' }
    const view: ShareView = { kind: 'acceptance', case: sentView.case, progressToken: 'prog', acceptance }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(view))))
    renderShare()

    const next = await screen.findByRole('region', { name: '接下來' })
    expect(next).toHaveTextContent('設計師會用 LINE 傳連結給您')
    expect(next).toHaveTextContent('保固到 2027/12/20')
    expect(within(next).getByRole('link', { name: '看保固與報修' })).toHaveAttribute('href', '/s/prog#warranty-card-title')
  })

  it('shows trades coming on site in the next two weeks on the progress link', async () => {
    const summary = {
      confirmedQuoteTotal: 0,
      approvedChangeTotal: 0,
      pendingChangeTotal: 0,
      contractTotal: 0,
      changeOrderPercent: 0,
      changeOrderWarning: false,
      paidTotal: 0,
      overduePaymentsCount: 0,
      signedDocumentsCount: 0,
      openPunchItems: 0,
      pendingSelections: 0,
    quoteWaitingDays: null,
    }
    const view: ShareView = {
      kind: 'progress',
      case: sentView.case,
      progress: {
        siteLogs: [],
        changeOrders: [],
        payments: [],
        money: { contractReady: false, construction: { lines: [], total: 0, paid: 0, remaining: 0 }, retentionHeld: 0, designFees: { lines: [{ name: '丈量費', amount: 3000, status: 'paid', paidOn: '2026-11-21', paidAmount: 3000 }], total: 3000, paid: 3000, remaining: 0 }, advances: { lines: [], total: 0, paid: 0, remaining: 0 }, paidTotal: 3000, remainingTotal: 0 },
        summary,
        upcoming: [{ trade: '泥作', startsOn: '2026-12-15', endsOn: '2026-12-16' }],
        weekAhead: [{ date: '2026-12-15', trades: ['泥作'] }],
        schedule: [
          { trade: '拆除', startsOn: '2026-12-01', endsOn: '2026-12-02' },
          { trade: '泥作', startsOn: '2026-12-15', endsOn: '2026-12-16' },
        ],
        finishChanges: [{ id: 1, caseId: 1, fromOn: '2027-01-31', toOn: '2027-02-15', reason: '業主追加衛浴變更', changedAt: '2026-12-10T02:00:00Z' }],
        canRepair: false,
        documents: [{ id: 7, caseId: 1, groupId: 5, title: '水電配置圖', category: 'drawing', version: 2, contentType: 'application/pdf', size: 204800, note: '廚房插座移到右側', clientVisible: true, createdAt: '2026-12-09T02:00:00Z', latest: true }],
        designFees: [{ id: 9, caseId: 1, position: 0, name: '丈量費', amount: 3000, requestedAt: '2026-11-20T02:00:00Z', paidAt: '2026-11-21T02:00:00Z', paidRecordedAt: null, paidAmount: 3000, receiptNo: '', status: 'paid', shareToken: '', adjustments: [] }],
        repairs: [],
        canRequest: false,
        requests: [],
        todos: [],
        warranty: null,
        selections: [
          {
            id: 1,
            caseId: 1,
            location: '客浴',
            item: '地磚',
            spec: '冠軍 60x60 霧面灰',
            note: '',
            trade: '',
            photoIds: [],
            status: 'confirmed',
            confirmedAt: '2026-12-09T02:00:00Z',
            confirmedBy: '王先生',
            createdAt: '2026-12-08T00:00:00Z',
          },
        ],
      },
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(view))))
    renderShare()

    expect(await screen.findByRole('heading', { name: '接下來 7 天' })).toBeInTheDocument()
    expect(screen.getByText('今天 12/15（二）')).toBeInTheDocument()
    expect(screen.getByText('12/1～12/2')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '已確認的選材' })).toBeInTheDocument()
    expect(screen.getByText('冠軍 60x60 霧面灰')).toBeInTheDocument()
    expect(screen.getByText('預計完工 2027/2/15（改過 1 次）')).toBeInTheDocument()
    expect(screen.getByText('2027/1/31 → 2027/2/15')).toBeInTheDocument()
    expect(screen.getByText('業主追加衛浴變更')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '設計費' })).toBeInTheDocument()
    expect(screen.getByText('丈量費')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '水電配置圖' })).toHaveAttribute('href', '/api/share/abc/documents/7')

    cleanup()
    const accepted: ShareView = {
      ...view,
      case: { ...view.case, finishOn: undefined },
      progress: { ...view.progress!, acceptedAt: '2026-12-14T02:00:00Z' },
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(accepted))))
    renderShare()
    expect(await screen.findByText('已於 2026/12/14 驗收')).toBeInTheDocument()
    expect(screen.queryByText(/預計完工/)).toBeNull()
  })

  it('lets the client confirm a meeting note with their name', async () => {
    const meeting = {
      id: 1,
      caseId: 1,
      heldOn: '2026-12-01',
      title: '廚房現場討論',
      attendees: '王先生',
      body: '1. 廚房改 L 型',
      status: 'sent' as const,
      createdAt: '2026-12-01T02:00:00Z',
      sentAt: '2026-12-01T02:00:00Z',
      confirmedAt: null,
      confirmedBy: '',
      shareToken: '',
    }
    const view: ShareView = { kind: 'meeting', case: sentView.case, meeting }
    const confirmed: ShareView = { ...view, meeting: { ...meeting, status: 'confirmed', confirmedAt: '2026-12-02T02:00:00Z', confirmedBy: '王先生' } }
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(jsonResponse(init?.method === 'POST' ? confirmed : view))),
    )
    renderShare()

    expect(await screen.findByText('1. 廚房改 L 型')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: '簽名區' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王先生' } })
    fireEvent.click(screen.getByRole('button', { name: '我確認以上內容' }))
    expect(await screen.findByText(/王先生 已於/)).toBeInTheDocument()
  })

  it('shows the crew their arrival, drawings and a confirm button', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-10T02:00:00Z') })
    const drawing = { id: 9, caseId: 1, groupId: 5, title: '水電配置圖', category: 'drawing' as const, version: 3, contentType: 'application/pdf', size: 1024, note: '', clientVisible: false, createdAt: '2026-12-09T02:00:00Z', latest: true }
    const crew = { trade: '水電', crewName: '阿明', startsOn: '2026-12-14', endsOn: '2026-12-16', note: '先拉總開關', siteRules: '管理室 02-2700-1234\n電梯要先登記', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], drawings: [drawing], reschedule: null, neighbors: [], work: { hasConfirmedQuote: true, items: [{ name: '總開關箱', brandModel: '', unit: '組', key: 'quote:1:0', quantityMilli: 1000, note: '', changeOrderNumber: 0, changeOrderTitle: '', changeOrderReason: '', approvedOn: '' }] } }
    const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '台中市西區民生路 1 號', clientName: '' }, crew }
    const confirmed: ShareView = { ...view, crew: { ...crew, confirmedAt: '2026-12-10T02:00:00Z', confirmedBy: '阿明' } }
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(jsonResponse(init?.method === 'POST' ? confirmed : view)))
    vi.stubGlobal('fetch', fetchMock)
    renderShare()

    expect(await screen.findByText((_, node) => node?.className === 'crew-hero__dates' && node.textContent === '12/14（一）～12/16（三）')).toBeInTheDocument()
    expect(screen.queryByText('週日也上工')).not.toBeInTheDocument()
    expect(screen.getByText(/進場通知/)).toBeInTheDocument()
    expect(screen.getByText('先拉總開關')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '施工項目' })).toHaveTextContent('總開關箱1 組')
    expect(screen.getByRole('region', { name: '工地須知' })).toHaveTextContent('管理室 02-2700-1234')
    expect(screen.getByRole('link', { name: '水電配置圖' })).toHaveAttribute('href', '/api/share/abc/documents/9')
    expect(screen.getByRole('link', { name: '用地圖導航到工地' })).toHaveAttribute('href', expect.stringContaining(encodeURIComponent('台中市西區民生路 1 號')))
    expect(screen.getByRole('link', { name: '把進場日期加入行事曆' })).toHaveAttribute('href', '/api/share/abc/calendar.ics')
    expect(screen.queryByLabelText('您的姓名')).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: '署名' })).toHaveTextContent('署名：阿明不是我，改名')
    expect(screen.getAllByRole('button', { name: '不是我，改名' })).toHaveLength(1)
    expect(screen.getByRole('button', { name: '已經做完了？回報完工' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '可以進場，確認' }))
    expect(await screen.findByText(/阿明 已於 .* 確認可以進場/)).toBeInTheDocument()
    expect({ ...localStorage }).toEqual({ 'crewSignerName:abc': '阿明' })
    expect(fetchMock).toHaveBeenLastCalledWith('/api/share/abc/confirm', expect.objectContaining({ method: 'POST' }))
  })

  it('keeps one crew name across the labor report and the arrival confirmation', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'))
    const crew = { trade: '泥作', crewName: '阿明師傅', startsOn: '2026-12-14', endsOn: '2026-12-20', note: '', siteRules: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: false, items: [] }, labor: { dayRate: 3200, claimed: 0, days: [], ack: null } }
    const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew }
    const reported: ShareView = { ...view, crew: { ...crew, labor: { ...crew.labor, days: [{ workOn: '2026-12-15', workers: 1, note: '' }] } } }
    vi.stubGlobal('fetch', vi.fn((_input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(jsonResponse(init?.method === 'POST' ? reported : view))))
    renderShare()

    const labor = await screen.findByRole('region', { name: '出工回報' })
    expect(within(labor).getByText('昨天').tagName).toBe('BUTTON')
    expect(within(labor).queryByText('12/13')).not.toBeInTheDocument()
    expect(screen.queryAllByLabelText(/您的姓名/)).toHaveLength(0)
    expect(screen.getAllByRole('button', { name: '不是我，改名' })).toHaveLength(1)
    const signer = screen.getByRole('group', { name: '署名' })
    expect(signer).toHaveTextContent('署名：阿明師傅')
    fireEvent.click(within(signer).getByRole('button', { name: '不是我，改名' }))
    fireEvent.change(screen.getByLabelText(/您的姓名/), { target: { value: '阿明' } })
    fireEvent.click(within(labor).getByRole('button', { name: '回報今天出工 1 人' }))
    expect(await within(labor).findByRole('button', { name: '今天 ✓1' })).toBeInTheDocument()
    expect(screen.queryAllByLabelText(/您的姓名/)).toHaveLength(0)
    expect(screen.getByRole('group', { name: '署名' })).toHaveTextContent('署名：阿明不是我，改名')
    expect(within(labor).queryByText(/署名/)).toBeNull()
    expect(screen.getByText('✓ 今天已回報出工 1 人')).toBeInTheDocument()
    expect(localStorage.getItem('crewSignerName:abc')).toBe('阿明')
  })

  it('tells the crew the schedule includes Sundays', async () => {
    const crew = { trade: '泥作', crewName: '阿明', startsOn: '2026-12-21', endsOn: '2026-12-29', sundayWork: true, note: '', siteRules: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: false, items: [] } }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew }))))
    renderShare()

    const summary = await screen.findByRole('region', { name: '進場資訊' })
    expect(within(summary).getByText('週日也上工')).toBeInTheDocument()
  })

  it('shows allowed hours and the coming non-working days in the site rules', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-22T02:00:00Z'))
    const workCalendar = { offWeekdays: [0], offDates: [{ date: '2026-12-25', reason: '行憲紀念日' }] }
    const crew = { trade: '泥作', crewName: '阿明', startsOn: '2026-12-21', endsOn: '2026-12-29', note: '', siteRules: '', workHours: '平日 08:30–17:30', workCalendar, confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: false, items: [] } }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew }))))
    renderShare()

    const rules = await screen.findByRole('region', { name: '工地須知' })
    expect(rules).toHaveTextContent('可施工時間：平日 08:30–17:30')
    expect(rules).toHaveTextContent('這段期間不能施工：12/25（五）行憲紀念日、12/27（日）')
    cleanup()

    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: { ...crew, sundayWork: true } }))))
    renderShare()
    const sundayRules = await screen.findByRole('region', { name: '工地須知' })
    expect(sundayRules).toHaveTextContent('這段期間不能施工：12/25（五）行憲紀念日')
    expect(sundayRules).not.toHaveTextContent('12/27')
    vi.useRealTimers()
  })

  it('lets the crew ask for new dates instead of confirming', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T02:00:00Z'))
    const neighbors = [{ trade: '木作', startsOn: '2027-01-08', endsOn: '2027-01-12', status: 'pending' as const, previous: false }]
    const crew = { trade: '水電', crewName: '阿明', startsOn: '2026-12-14', endsOn: '2026-12-16', note: '', siteRules: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors, work: { hasConfirmedQuote: false, items: [] } }
    const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew }
    const reschedule = { requestedAt: '2026-12-10T02:00:00Z', by: '阿明', startsOn: '2027-01-05', endsOn: '2027-01-07', reason: '前一場延誤' }
    const requested: ShareView = { ...view, crew: { ...crew, reschedule } }
    const calls: { url: string; body: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          calls.push({ url: String(input), body: JSON.parse(String(init.body)) })
          return Promise.resolve(jsonResponse(requested))
        }
        return Promise.resolve(jsonResponse(view))
      }),
    )
    renderShare()

    fireEvent.click(await screen.findByRole('button', { name: '無法如期進場' }))
    const form = screen.getByRole('form', { name: '無法如期進場' })
    expect(within(form).getByLabelText('可以進場的日期')).toHaveValue('2026-12-14')
    fireEvent.click(within(form).getByRole('button', { name: '送出改期需求' }))
    expect(await within(form).findByText('請改成新的進場日期')).toBeInTheDocument()
    fireEvent.change(within(form).getByLabelText('可以進場的日期'), { target: { value: '2027-01-06' } })
    expect(within(form).getByRole('status')).toHaveTextContent('改到 1/6～1/8 會和木作（1/8 進場）重疊，設計師會再跟你確認')
    fireEvent.change(within(form).getByLabelText('可以進場的日期'), { target: { value: '2027-01-05' } })
    expect(within(form).queryByRole('status')).not.toBeInTheDocument()
    fireEvent.click(within(form).getByRole('button', { name: '其他' }))
    expect(within(form).getByLabelText('原因說明')).toHaveValue('其他：')
    fireEvent.click(within(form).getByRole('button', { name: '送出改期需求' }))
    expect(await within(form).findByText('請寫無法如期進場的原因')).toBeInTheDocument()
    fireEvent.click(within(form).getByRole('button', { name: '前一個工地延誤' }))
    expect(within(form).getByRole('button', { name: '前一個工地延誤' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(within(form).getByLabelText('原因說明'), { target: { value: '前一個工地延誤：週一才收尾' } })
    expect(within(form).queryByLabelText(/姓名/)).toBeNull()
    fireEvent.click(within(form).getByRole('button', { name: '送出改期需求' }))

    expect(await screen.findByRole('region', { name: '改期需求' })).toHaveTextContent('1/5（二）～1/7（四）')
    expect(calls).toEqual([{ url: '/api/share/abc/reschedule', body: { name: '阿明', startsOn: '2027-01-05', endsOn: '', reason: '前一個工地延誤：週一才收尾' } }])
    expect(screen.getByRole('button', { name: '改提其他日期' })).toBeInTheDocument()
    expect(screen.getByText(/原本的日期也可以/)).toBeInTheDocument()
  })

  it('lets the crew report the work done with a note', async () => {
    const crew = { trade: '水電', crewName: '阿明', startsOn: '2026-12-14', endsOn: '2026-12-16', note: '', siteRules: '', confirmedAt: '2026-12-10T02:00:00Z', confirmedBy: '阿明', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: false, items: [] } }
    const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew }
    const done: ShareView = { ...view, crew: { ...crew, doneAt: '2026-12-16T09:00:00Z', doneBy: '阿明', doneNote: '管線已試壓' } }
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          bodies.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse(done))
        }
        return Promise.resolve(jsonResponse(view))
      }),
    )
    renderShare()

    expect(await screen.findByText(/阿明 已於 .* 確認可以進場/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '做完了，回報完工' }))
    expect(screen.queryByLabelText(/姓名/)).toBeNull()
    fireEvent.change(screen.getByLabelText('說明（選填）'), { target: { value: '管線已試壓' } })
    fireEvent.click(screen.getByRole('button', { name: '送出完工回報' }))
    expect(await screen.findByText(/阿明 已於 .* 回報完工/)).toBeInTheDocument()
    expect(screen.getByText('管線已試壓')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '無法如期進場' })).toBeNull()
    expect(bodies[0]).toEqual({ name: '阿明', note: '管線已試壓', photoIds: [], unfinishedItemKeys: [], handoffNote: '', handoffPhotoIds: [] })
  })

  it('lets the crew uncheck work items that are not finished yet', async () => {
    const item = { brandModel: '', unit: '式', quantityMilli: 1000, note: '', changeOrderNumber: 0, changeOrderTitle: '', changeOrderReason: '', approvedOn: '' }
    const items = [
      { ...item, key: 'quote:3:0', name: '總開關箱' },
      { ...item, key: 'quote:3:1', name: '浴室排水' },
      { ...item, key: 'change_order:8:0', name: '取消陽台插座', quantityMilli: -1000, changeOrderNumber: 1, changeOrderTitle: '取消插座' },
      { ...item, key: 'change_order:9:0', name: '廚房加迴路', changeOrderNumber: 2, changeOrderTitle: '加迴路' },
    ]
    const crew = { trade: '水電', crewName: '阿明', startsOn: '2026-12-14', endsOn: '2026-12-16', note: '', siteRules: '', confirmedAt: '2026-12-10T02:00:00Z', confirmedBy: '阿明', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: true, items } }
    const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew }
    const unfinished = [
      { key: 'quote:3:1', name: '浴室排水', changeOrderNumber: 0 },
      { key: 'change_order:9:0', name: '廚房加迴路', changeOrderNumber: 2 },
    ]
    const done: ShareView = { ...view, crew: { ...crew, doneAt: '2026-12-16T09:00:00Z', doneBy: '阿明', unfinished } }
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          bodies.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse(done))
        }
        return Promise.resolve(jsonResponse(view))
      }),
    )
    renderShare()

    fireEvent.click(await screen.findByRole('button', { name: '做完了，回報完工' }))
    const checklist = screen.getByRole('group', { name: '施工項目做完了嗎？' })
    const boxes = within(checklist).getAllByRole('checkbox')
    expect(boxes).toHaveLength(3)
    expect(within(checklist).queryByText('取消陽台插座')).toBeNull()
    boxes.forEach((box) => expect(box).toBeChecked())
    fireEvent.click(within(checklist).getByRole('checkbox', { name: '廚房加迴路（變更單 #2）' }))
    fireEvent.click(within(checklist).getByRole('checkbox', { name: '浴室排水' }))
    fireEvent.click(screen.getByRole('button', { name: '送出完工回報' }))

    const report = await screen.findByRole('region', { name: '完工回報' })
    expect(report).toHaveTextContent('完工回報：2 項未完成浴室排水廚房加迴路（變更單 #2）')
    expect(bodies[0]).toEqual({ name: '阿明', note: '', photoIds: [], unfinishedItemKeys: ['quote:3:1', 'change_order:9:0'], handoffNote: '', handoffPhotoIds: [] })
  })

  it('lets the crew report leftover items done later', async () => {
    const unfinished = [
      { key: 'quote:3:1', name: '浴室排水', changeOrderNumber: 0 },
      { key: 'change_order:9:0', name: '廚房加迴路', changeOrderNumber: 2 },
    ]
    const crew = { trade: '水電', crewName: '阿明', startsOn: '2026-12-14', endsOn: '2026-12-16', note: '', siteRules: '', confirmedAt: '2026-12-10T02:00:00Z', confirmedBy: '阿明', doneAt: '2026-12-16T09:00:00Z', doneBy: '阿明', doneNote: '', unfinished, photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: true, items: [] } }
    const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew }
    const finished: ShareView = { ...view, crew: { ...crew, unfinished: [] } }
    const posted: { url: string; body: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push({ url: String(input), body: JSON.parse(String(init.body)) })
          return Promise.resolve(jsonResponse(finished))
        }
        return Promise.resolve(jsonResponse(view))
      }),
    )
    renderShare()

    fireEvent.click(await screen.findByRole('button', { name: '補完回報' }))
    fireEvent.click(screen.getByRole('button', { name: '送出補完回報' }))
    expect(await screen.findByText('請勾選已經補完的項目')).toBeInTheDocument()
    expect(posted).toHaveLength(0)

    const form = screen.getByRole('form', { name: '補完回報' })
    fireEvent.click(within(form).getByLabelText('浴室排水'))
    fireEvent.click(within(form).getByLabelText('廚房加迴路（變更單 #2）'))
    fireEvent.change(within(form).getByLabelText('說明（選填）'), { target: { value: ' 都補好了 ' } })
    fireEvent.click(screen.getByRole('button', { name: '送出補完回報' }))

    await vi.waitFor(() => expect(screen.queryByRole('region', { name: '完工回報' })).toBeNull())
    expect(screen.queryByRole('button', { name: '補完回報' })).toBeNull()
    expect(posted).toEqual([{ url: '/api/share/abc/leftover-done', body: { name: '阿明', note: '都補好了', photoIds: [], itemKeys: ['quote:3:1', 'change_order:9:0'] } }])
  })

  it('shows the designer rework request and reports the rework done', async () => {
    const rework = { requestedAt: '2026-12-17T02:00:00Z', note: '浴室門檻矽利康沒收邊', photoIds: [21], doneAt: null, doneBy: '', doneNote: '' }
    const crew = { trade: '水電', crewName: '阿明', startsOn: '2026-12-14', endsOn: '2026-12-16', note: '', siteRules: '', confirmedAt: '2026-12-10T02:00:00Z', confirmedBy: '阿明', doneAt: '2026-12-16T09:00:00Z', doneBy: '阿明', doneNote: '', unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: true, items: [] }, doneConfirmedAt: null, rework }
    const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew }
    const reported: ShareView = { ...view, crew: { ...crew, rework: { ...rework, doneAt: '2026-12-18T02:00:00Z', doneBy: '阿明', doneNote: '已重新收邊' } } }
    const posted: { url: string; body: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push({ url: String(input), body: JSON.parse(String(init.body)) })
          return Promise.resolve(jsonResponse(reported))
        }
        return Promise.resolve(jsonResponse(view))
      }),
    )
    renderShare()

    const box = await screen.findByRole('region', { name: '設計師請您補做' })
    expect(within(box).getByText('浴室門檻矽利康沒收邊')).toBeInTheDocument()
    expect(within(box).getByRole('img', { name: '要補做的地方' })).toBeInTheDocument()
    expect(screen.getByText('請補做', { selector: '.badge' })).toBeInTheDocument()
    fireEvent.click(within(box).getByRole('button', { name: '補好了，回報補做完成' }))
    const form = screen.getByRole('form', { name: '補做完成回報' })
    fireEvent.change(within(form).getByLabelText('說明（選填）'), { target: { value: ' 已重新收邊 ' } })
    fireEvent.click(within(form).getByRole('button', { name: '送出補做完成' }))

    expect(await screen.findByText(/^阿明 已於 .* 回報補做完成，等設計師確認$/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '設計師請您補做' })).toBeNull()
    const request = screen.getByText('設計師當時要求：浴室門檻矽利康沒收邊').closest('details')
    expect(request).not.toHaveAttribute('open')
    expect(within(request as HTMLElement).getByText('・1 張照片')).toBeInTheDocument()
    expect(within(request as HTMLElement).getByRole('img', { name: '當時要補做的地方', hidden: true })).toHaveAttribute('src', expect.stringContaining('/api/share/abc/photos/21'))
    expect(posted).toEqual([{ url: '/api/share/abc/rework-done', body: { name: '阿明', note: '已重新收邊', photoIds: [] } }])
  })

  it('tells the crew the designer confirmed the work', async () => {
    const crew = { trade: '水電', crewName: '阿明', startsOn: '2026-12-14', endsOn: '2026-12-16', note: '', siteRules: '', confirmedAt: '2026-12-10T02:00:00Z', confirmedBy: '阿明', doneAt: '2026-12-16T09:00:00Z', doneBy: '阿明', doneNote: '', unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: true, items: [] }, doneConfirmedAt: '2026-12-17T02:00:00Z', rework: null }
    const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(view))))
    renderShare()

    expect(await screen.findByText(/^設計師已確認完工（.*），辛苦了！$/)).toBeInTheDocument()
    expect(screen.getByText('已確認完工', { selector: '.badge' })).toBeInTheDocument()
  })

  it('keeps the designer rework request on the crew link after confirmation', async () => {
    const rework = { requestedAt: '2026-12-17T02:00:00Z', note: '浴室門檻矽利康沒收邊', photoIds: [], doneAt: '2026-12-18T02:00:00Z', doneBy: '阿明', doneNote: '' }
    const crew = { trade: '水電', crewName: '阿明', startsOn: '2026-12-14', endsOn: '2026-12-16', note: '', siteRules: '', confirmedAt: '2026-12-10T02:00:00Z', confirmedBy: '阿明', doneAt: '2026-12-16T09:00:00Z', doneBy: '阿明', doneNote: '', unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: true, items: [] }, doneConfirmedAt: '2026-12-19T02:00:00Z', rework }
    const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(view))))
    renderShare()

    expect(await screen.findByText(/^設計師已確認完工（.*），辛苦了！$/)).toBeInTheDocument()
    expect(screen.getByText('設計師當時要求：浴室門檻矽利康沒收邊')).toBeInTheDocument()
    expect(screen.queryByText('・0 張照片')).toBeNull()
  })

  it('opens the latest version of a shared drawing', async () => {
    const view: ShareView = { kind: 'document', case: sentView.case, document: { id: 7, caseId: 1, groupId: 5, title: '水電配置圖', category: 'drawing', version: 2, contentType: 'application/pdf', size: 204800, note: '廚房插座移到右側', clientVisible: true, createdAt: '2026-12-09T02:00:00Z', latest: true } }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(view))))
    renderShare()

    expect(await screen.findByRole('heading', { name: '水電配置圖' })).toBeInTheDocument()
    expect(screen.getByText('第 2 版')).toBeInTheDocument()
    expect(screen.getByText('廚房插座移到右側')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '開啟 PDF' })).toHaveAttribute('href', '/api/share/abc/document')
  })

  it('shows the studio name and contacts when the designer filled them in', async () => {
    const view: ShareView = {
      ...sentView,
      studio: { name: '木與光設計', phone: '0912-345-678', lineId: 'wood.light', taxId: '', address: '', bankName: '', bankAccount: '', accountName: '', targetMarginPercent: 0 },
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(view))))
    renderShare()

    expect(await screen.findByText('木與光設計', { selector: '.share-top-bar__name' })).toBeInTheDocument()
    expect(screen.getByText('報價單')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '0912-345-678' })).toHaveAttribute('href', 'tel:0912345678')
    expect(screen.getByText('wood.light')).toBeInTheDocument()
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    fireEvent.click(screen.getByRole('button', { name: '複製 LINE ID wood.light' }))
    expect(await screen.findByRole('button', { name: '已複製 LINE ID wood.light' })).toHaveTextContent('已複製')
    expect(writeText).toHaveBeenCalledWith('wood.light')
    Reflect.deleteProperty(navigator, 'clipboard')
  })

  it('shows the subtotal and discount when the quote has one', async () => {
    const view: ShareView = { ...sentView, quote: { ...quote, discount: 2500, total: 160000 } }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(view))))
    renderShare()

    expect(await screen.findByText('優惠折讓')).toBeInTheDocument()
    expect(screen.getByText('第 1 版・報價日期 2026/12/3')).toBeInTheDocument()
    expect(screen.getByRole('row', { name: '小計 NT$ 162,500' })).toBeInTheDocument()
    expect(screen.getByRole('row', { name: '合計 NT$ 160,000' })).toBeInTheDocument()
  })

  it('shows the bank account on an unpaid payment notice', async () => {
    const view: ShareView = {
      kind: 'payment',
      case: sentView.case,
      payment: {
        id: 1,
        caseId: 1,
        position: 1,
        name: '第 1 期',
        amount: 300000,
        requestedAt: '2026-12-01T02:00:00Z',
        paidAt: null,
        paidRecordedAt: null,
        paidAmount: 0,
        receiptNo: '',
        status: 'requested',
        shareToken: 'abc',
        adjustments: [],
      },
      studio: { name: '木與光設計', phone: '', lineId: '', taxId: '', address: '', bankName: '台灣銀行 信義分行', bankAccount: '123-456-789012', accountName: '木與光設計有限公司', targetMarginPercent: 0 },
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(view))))
    renderShare()

    expect(await screen.findByText('123-456-789012')).toBeInTheDocument()
    expect(screen.getByText('戶名 木與光設計有限公司')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '複製帳號' })).toBeInTheDocument()
  })

  it('shows how a change order moves the contract total', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-08T02:00:00Z') })
    const order: ChangeOrder = {
      id: 3,
      caseId: 1,
      number: 2,
      title: '改用超耐磨地板',
      reason: '',
      status: 'sent',
      total: 30000,
      items: [],
      photoIds: [],
      sentAt: '2026-12-05T02:00:00Z',
      decidedAt: null,
      decidedBy: '',
      rejectReason: '',
      shareToken: 'abc',
      createdAt: '2026-12-05T02:00:00Z',
      signed: false,
      extraDays: 5,
      replyDays: 3,
      replyBy: '2026-12-08',
    }
    const view: ShareView = { kind: 'change_order', case: { ...sentView.case, finishOn: '2027-01-30' }, changeOrder: order, contract: { quoteTotal: 1000000, otherApprovedChange: 50000 } }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(view))))
    renderShare()

    expect(await screen.findByText('同意後合約金額')).toBeInTheDocument()
    expect(screen.getByText('NT$ 1,080,000')).toBeInTheDocument()
    expect(screen.getByText('之前已同意的追加減')).toBeInTheDocument()
    expect(screen.getByText('工期增加 5 天，同意後預計完工日延到 2027/2/4')).toBeInTheDocument()
    expect(screen.getByText('請於 12/8（二）前回覆，以免影響工期')).toBeInTheDocument()
    cleanup()
    vi.setSystemTime(new Date('2026-12-09T02:00:00Z'))
    renderShare()
    expect(await screen.findByText('請儘快回覆，以免影響工期')).toBeInTheDocument()
    cleanup()

    const lunarNewYear = ['2027-02-04', '2027-02-05', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09', '2027-02-10'].map((date) => ({ date, reason: '春節' }))
    const withCalendar: ShareView = { ...view, case: { ...view.case, workCalendar: { offWeekdays: [0], offDates: lunarNewYear } } }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(withCalendar))))
    renderShare()
    expect(await screen.findByText('工期增加 5 天，同意後預計完工日延到 2027/2/12')).toBeInTheDocument()
  })

  it('reads a reducing change order as a reduction, not a negative amount', async () => {
    const order: ChangeOrder = {
      id: 4,
      caseId: 1,
      number: 3,
      title: '取消層板',
      reason: '',
      status: 'sent',
      total: -2000,
      items: [],
      photoIds: [],
      sentAt: '2026-12-05T02:00:00Z',
      decidedAt: null,
      decidedBy: '',
      rejectReason: '',
      shareToken: 'abc',
      createdAt: '2026-12-05T02:00:00Z',
      signed: false,
      extraDays: 0,
      replyDays: 0,
      replyBy: '',
      billing: { merged: false, periods: [{ number: 3, name: '完工驗收' }] },
    }
    const view: ShareView = { kind: 'change_order', case: sentView.case, changeOrder: order, contract: { quoteTotal: 100000, otherApprovedChange: 0 } }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(view))))
    renderShare()

    expect(await screen.findByText('本變更單減少')).toBeInTheDocument()
    expect(screen.getByText('NT$ 2,000', { selector: 'dd .money' })).toBeInTheDocument()
    expect(screen.getByText('同意後合約減少 NT$ 2,000。')).toBeInTheDocument()
    expect(screen.getByText('同意後這筆減少會從工程款第 3 期（完工驗收）扣除')).toBeInTheDocument()
  })

  it('groups quote items by trade with subtotals', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(sentView))))
    renderShare()

    expect(await screen.findByRole('rowheader', { name: '一、木作工程' })).toBeInTheDocument()
    expect(screen.getByRole('rowheader', { name: '二、油漆工程' })).toBeInTheDocument()
    expect(screen.getByText('NT$ 123,500', { selector: '.items-table__group .money' })).toBeInTheDocument()
  })

  it('turns a paid payment notice into a receipt with the amount in words', async () => {
    const view: ShareView = {
      kind: 'payment',
      case: sentView.case,
      payment: {
        id: 1,
        caseId: 1,
        position: 1,
        name: '簽約金',
        amount: 48000,
        requestedAt: '2026-12-01T02:00:00Z',
        paidAt: '2026-12-03T00:00:00Z',
        paidRecordedAt: null,
        paidAmount: 48000,
        receiptNo: 'AB-12345678',
        status: 'paid',
        shareToken: 'abc',
        adjustments: [],
      },
      studio: { name: '木與光設計', phone: '', lineId: '', taxId: '12345678', address: '', bankName: '', bankAccount: '1', accountName: '', targetMarginPercent: 0 },
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(view))))
    renderShare()

    expect(await screen.findByRole('heading', { name: '收款收據' })).toBeInTheDocument()
    expect(screen.getByText('木與光設計・收款收據')).toBeInTheDocument()
    expect(screen.getByText('新臺幣 肆萬捌仟元整')).toBeInTheDocument()
    expect(screen.getByText('收款人 木與光設計（統編 12345678）')).toBeInTheDocument()
    expect(screen.getByText('發票／收據號碼 AB-12345678')).toBeInTheDocument()
    expect(screen.queryByText('匯款帳號')).not.toBeInTheDocument()
  })

  it('lets the client confirm every waiting selection at once', async () => {
    const tile = {
      id: 1,
      caseId: 1,
      location: '客浴',
      item: '地磚',
      spec: '冠軍 60x60 霧面灰',
      note: '',
      trade: '',
      photoIds: [],
      status: 'draft' as const,
      confirmedAt: null,
      confirmedBy: '',
      createdAt: '2026-12-08T00:00:00Z',
    }
    const waiting: ShareView = { kind: 'selections', case: { name: '林宅', address: '', clientName: '林小姐' }, selections: [tile] }
    const done: ShareView = {
      ...waiting,
      selections: [{ ...tile, status: 'confirmed', confirmedBy: '林小姐', confirmedAt: '2026-12-09T02:00:00Z' }],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/confirm') ? done : waiting))),
    )
    renderShare()
    expect(await screen.findByText('選材確認單')).toBeInTheDocument()
    expect(screen.getByText('冠軍 60x60 霧面灰')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林小姐' } })
    fireEvent.click(screen.getByRole('radio', { name: /就用這個/ }))
    fireEvent.click(screen.getByRole('button', { name: '確認這 1 項選材' }))
    expect(await screen.findByText(/林小姐 於/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /確認這/ })).not.toBeInTheDocument()
  })

  it('lets a crew report a punch item fixed from a punch link', async () => {
    const item = { id: 4, location: '客浴', description: '門關不緊', photoIds: [], fixReport: null, createdAt: '2026-12-01T00:00:00Z' }
    const view: ShareView = { kind: 'punch', case: { name: '林宅', address: '台北市大安區', clientName: '' }, punch: { trade: '木作', crewName: '阿明', items: [item] } }
    const reported: ShareView = {
      ...view,
      punch: { trade: '木作', crewName: '阿明', items: [{ ...item, fixReport: { by: '阿明', note: '鉸鏈調好了', at: '2026-12-10T02:00:00Z', photoIds: [] } }] },
    }
    const posted: { url: string; body: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push({ url: String(input), body: JSON.parse(String(init.body)) })
          return Promise.resolve(jsonResponse(reported))
        }
        return Promise.resolve(jsonResponse(view))
      }),
    )
    renderShare()

    expect(await screen.findByText('驗收缺失改善')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '要改善的缺失（1 項）' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '改好了，回報' }))
    const form = screen.getByRole('form', { name: '回報已改善' })
    fireEvent.change(within(form).getByLabelText('說明（選填）'), { target: { value: ' 鉸鏈調好了 ' } })
    fireEvent.click(within(form).getByRole('button', { name: '送出改善回報' }))

    expect(await screen.findByText('已回報，待設計師確認')).toBeInTheDocument()
    expect(screen.getByText(/阿明 於 .* 回報已改善：鉸鏈調好了/)).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: '回報已改善' })).toBeNull()
    expect(screen.getByRole('button', { name: '重新回報' })).toBeInTheDocument()
    expect(posted).toEqual([{ url: '/api/share/abc/punch-items/4/fix', body: { name: '阿明', note: '鉸鏈調好了', photoIds: [] } }])
  })

  it('shows open punch items of the trade on the crew link', async () => {
    const crew = { trade: '油漆', crewName: '李師傅', startsOn: '2026-12-14', endsOn: '2026-12-16', note: '', siteRules: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: false, items: [] },
      punchItems: [{ id: 6, location: '主臥', description: '天花板裂縫', photoIds: [3], fixReport: null, createdAt: '2026-12-01T00:00:00Z' }] }
    const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(view))))
    renderShare()

    const section = await screen.findByRole('region', { name: '驗收缺失' })
    expect(within(section).getByText('天花板裂縫')).toBeInTheDocument()
    expect(within(section).getByRole('img', { name: '缺失照片' })).toHaveAttribute('src', expect.stringContaining('/api/share/abc/photos/3'))
  })

  it('puts the defects before the entry information only on the link of a defect message', async () => {
    const crew = { trade: '油漆', crewName: '李師傅', startsOn: '2026-12-14', endsOn: '2026-12-16', note: '慢慢刷', siteRules: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: false, items: [] },
      punchItems: [{ id: 6, location: '主臥', description: '天花板裂縫', photoIds: [], fixReport: null, createdAt: '2026-12-01T00:00:00Z' }] }
    let shown: ShareView = { kind: 'crew', case: { name: '林宅', address: '台北市大安區', clientName: '' }, crew }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(shown))))
    const order = async () => {
      const entry = await screen.findByRole('region', { name: '進場資訊' })
      const defects = screen.queryByRole('region', { name: '驗收缺失' })
      return defects && entry.compareDocumentPosition(defects) & Node.DOCUMENT_POSITION_PRECEDING ? 'defects first' : 'entry first'
    }

    renderShare('#defects')
    expect(await order()).toBe('defects first')
    expect(screen.getByText('驗收缺失改善')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '要改善的缺失（1 項）' })).toBeInTheDocument()
    expect(screen.getByLabelText('注意事項')).toHaveTextContent('慢慢刷')
    expect(screen.getAllByRole('region', { name: '驗收缺失' })).toHaveLength(1)
    cleanup()

    renderShare()
    expect(await order()).toBe('entry first')
    expect(screen.getByText('進場通知')).toBeInTheDocument()
    cleanup()

    shown = { ...shown, crew: { ...crew, punchItems: [] } }
    renderShare('#defects')
    expect(await order()).toBe('entry first')
    expect(screen.getByText('進場通知')).toBeInTheDocument()
  })

  it('groups what the client has to accept by space and says what the crew already fixed', async () => {
    const item = (id: number, location: string, patch: Partial<PunchItem> = {}): PunchItem => ({ id, caseId: 1, location, trade: '油漆', description: `缺失${id}`, photoIds: [], status: 'open', createdAt: '2026-12-01T00:00:00Z', fixedAt: null, ...patch })
    const items = [item(1, '主臥', { reportedFixed: true }), item(2, '客廳'), item(3, ''), item(4, '主臥', { status: 'fixed' })]
    const view: ShareView = { kind: 'acceptance', case: sentView.case, acceptance: { items, acceptedAt: null, acceptedBy: '', signed: false } }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(view))))
    renderShare()

    expect(await screen.findByText('共 4 項，已改善 1 項，1 項師傅說改好了，等設計師檢查')).toBeInTheDocument()
    const bedroom = within(screen.getByRole('region', { name: '主臥' }))
    expect(bedroom.getAllByRole('listitem').map((row) => row.textContent)).toEqual(['油漆師傅說改好了缺失1', '油漆已改善缺失4'])
    expect(screen.getByRole('region', { name: '客廳' })).toHaveTextContent('待改善')
    expect(screen.getByRole('region', { name: '其他' })).toHaveTextContent('缺失3')
    expect(screen.getByText('還有 2 項待改善，另外 1 項等設計師檢查，全部完成後可以在這裡簽認驗收。')).toBeInTheDocument()
    cleanup()

    const passed = item(5, '客廳', { status: 'fixed', photoIds: [51], fixedPhotoIds: [61, 62] })
    const later: ShareView = { ...view, acceptance: { ...view.acceptance!, items: [items[0], passed] } }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(later))))
    renderShare()
    expect(await screen.findByText('1 項師傅說改好了，等設計師檢查，都通過後可以在這裡簽認驗收。')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '缺失5 原本' }).getAttribute('src')).toContain('/photos/51')
    expect(screen.getByRole('img', { name: '缺失5 改好' }).getAttribute('src')).toContain('/photos/61')
    fireEvent.click(screen.getByRole('button', { name: '看大圖：缺失5 改好第 2 張' }))
    expect(await screen.findByRole('dialog', { name: '看大圖' })).toHaveTextContent('改好')
  })

  it('asks a client who opened too many times to wait, and opens when they try again', async () => {
    const message = '短時間內開啟太多次，請等一分鐘再試'
    let busy = true
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(busy ? jsonResponse({ error: 'too_many_requests', message }, 429) : jsonResponse(sentView))))
    renderShare()
    const notice = await screen.findByRole('alert')
    expect(notice).toHaveTextContent(message)
    busy = false
    fireEvent.click(within(notice).getByRole('button', { name: '再試一次' }))
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.queryByText(message)).toBeNull()
  })

  it('can load again on the same page after the connection failed', async () => {
    const server = heldServer({ 'GET /share/abc': { body: sentView } })
    const recover = server.fail('GET /share/abc')
    renderShare()
    const retry = await screen.findByRole('button', { name: '再試一次' })
    recover()
    fireEvent.click(retry)
    expect(await screen.findByText('天花板')).toBeInTheDocument()
  })
})
