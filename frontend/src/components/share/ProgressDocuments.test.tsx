import { fireEvent, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChangeOrder, Quote, ShareView } from '../../api/types.ts'
import ChangeOrderView from './ChangeOrderView.tsx'
import { renderInRouter as render } from '../../test/router.tsx'
import ProgressView from './ProgressView.tsx'

const quote: Quote = {
  id: 4,
  caseId: 1,
  version: 2,
  status: 'confirmed',
  subtotal: 500000,
  discount: 0,
  total: 500000,
  items: [{ trade: '木作', name: '系統櫃', unit: '式', quantityMilli: 1000, unitPrice: 500000, brandModel: '', note: '', amount: 500000 }],
  sentAt: '2026-11-01T02:00:00Z',
  confirmedAt: '2026-11-03T02:00:00Z',
  confirmedBy: '王大明',
  shareToken: '',
  createdAt: '2026-11-01T00:00:00Z',
  terms: '保固一年',
  signed: true,
  validUntil: '',
  expired: false,
}

function changeOrder(overrides: Partial<ChangeOrder>): ChangeOrder {
  return {
    id: 7,
    caseId: 1,
    number: 1,
    title: '加做書櫃',
    reason: '業主想多放書',
    status: 'approved',
    total: 30000,
    items: [{ trade: '木作', name: '書櫃', unit: '式', quantityMilli: 1000, unitPrice: 30000, brandModel: '', note: '', amount: 30000 }],
    photoIds: [11, 12],
    sentAt: '2026-11-10T02:00:00Z',
    decidedAt: '2026-11-11T02:00:00Z',
    decidedBy: '王大明',
    rejectReason: '',
    shareToken: '',
    createdAt: '2026-11-10T00:00:00Z',
    signed: true,
    extraDays: 0,
    replyDays: 0,
    replyBy: '',
    ...overrides,
  }
}

const progress: NonNullable<ShareView['progress']> = {
  siteLogs: [],
  changeOrders: [changeOrder({}), changeOrder({ id: 8, number: 2, title: '改超耐磨地板', status: 'sent', decidedAt: null, decidedBy: '', signed: false, shareToken: 'co-token', photoIds: [] })],
  payments: [],
  money: { contractReady: false, construction: { lines: [], total: 0, paid: 0, remaining: 0 }, retentionHeld: 0, designFees: { lines: [], total: 0, paid: 0, remaining: 0 }, advances: { lines: [], total: 0, paid: 0, remaining: 0 }, paidTotal: 0, remainingTotal: 0 },
  summary: {
    confirmedQuoteTotal: 500000,
    approvedChangeTotal: 30000,
    pendingChangeTotal: 20000,
    contractTotal: 530000,
    changeOrderPercent: 0,
    changeOrderWarning: false,
    paidTotal: 0,
    overduePaymentsCount: 0,
    signedDocumentsCount: 0,
    openPunchItems: 0,
    pendingSelections: 0,
    quoteWaitingDays: null,
    changeWaitingDays: null,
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
  todos: [],
  warranty: null,
  quote,
}

describe('client documents on the progress link', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('opens the confirmed quote read-only with its signature from the progress link', () => {
    render(<ProgressView masthead={{ caseName: '林宅', address: '', period: '' }} token="prog" progress={progress} onUpdated={() => {}} />)

    fireEvent.click(screen.getByRole('button', { name: /報價單（第 2 版）/ }))

    expect(window.location.hash).toBe('#doc-quote')
    expect(screen.getByText('保固一年')).toBeInTheDocument()
    expect(screen.getByText(/王大明 已於/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '王大明 的簽名' })).toHaveAttribute('src', '/api/share/prog/signatures/quote/4')
    expect(screen.queryByRole('button', { name: '我確認這份報價' })).not.toBeInTheDocument()
    expect(screen.queryByText('報價與變更紀錄')).not.toBeInTheDocument()
  })

  it('shows an approved change order with contract impact and returns to progress', () => {
    render(<ProgressView masthead={{ caseName: '林宅', address: '', period: '' }} token="prog" progress={progress} onUpdated={() => {}} />)

    fireEvent.click(screen.getByRole('button', { name: /#1 加做書櫃/ }))

    expect(screen.getByText('業主想多放書')).toBeInTheDocument()
    expect(screen.getByText('目前合約金額')).toBeInTheDocument()
    expect(screen.getByText('NT$ 530,000')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '王大明 的簽名' })).toHaveAttribute('src', '/api/share/prog/signatures/change_order/7')

    fireEvent.click(screen.getByRole('button', { name: '‹ 回到施工進度' }))
    expect(screen.getByRole('heading', { name: '報價與變更紀錄' })).toBeInTheDocument()
  })

  it('sends a pending change order to its own sign-off link instead of signing here', () => {
    window.history.replaceState(null, '', '/s/prog#doc-change-8')
    render(<ProgressView masthead={{ caseName: '林宅', address: '', period: '' }} token="prog" progress={progress} onUpdated={() => {}} />)

    expect(screen.getByRole('heading', { name: '#2 改超耐磨地板' })).toBeInTheDocument()
    expect(screen.getByText(/請用設計師在 LINE 傳給您的「變更單簽認連結」/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '前往回覆' })).toHaveAttribute('href', '/s/co-token')
    expect(screen.queryByRole('button', { name: '我同意這份變更' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '我不同意' })).not.toBeInTheDocument()
  })

  it('writes a reduction change order as 減 in the list and the read-only detail', () => {
    const reduction = changeOrder({
      id: 9,
      number: 3,
      title: '取消客房地板',
      total: -26000,
      items: [{ trade: '地板', name: '超耐磨地板', unit: '坪', quantityMilli: -4000, unitPrice: 6500, brandModel: '', note: '', amount: -26000 }],
      photoIds: [],
    })
    const reduced = { ...progress, changeOrders: [changeOrder({}), reduction], summary: { ...progress.summary, approvedChangeTotal: 4000, contractTotal: 504000 } }
    render(<ProgressView masthead={{ caseName: '林宅', address: '', period: '' }} token="prog" progress={reduced} onUpdated={() => {}} />)

    const entry = screen.getByRole('button', { name: /#3 取消客房地板/ })
    expect(entry).toHaveTextContent('減少 NT$ 26,000')
    expect(screen.getByRole('button', { name: /#1 加做書櫃/ })).toHaveTextContent('追加 NT$ 30,000')

    fireEvent.click(entry)
    const row = screen.getByText('超耐磨地板').closest('tr') as HTMLElement
    expect(within(row).getByText('減項')).toBeInTheDocument()
    expect(within(row).getByText('減 4 坪 × NT$ 6,500')).toBeInTheDocument()
    expect(within(row).getByText('減 NT$ 26,000')).toBeInTheDocument()
    expect(screen.getByText('合計減少')).toBeInTheDocument()
    expect(screen.getByText('本單減項 1 項，合計減少 NT$ 26,000')).toBeInTheDocument()
    expect(screen.getByText('之前已同意的追加減').nextElementSibling).toHaveTextContent('追加 NT$ 30,000')
    expect(screen.getByText('本變更單減少')).toBeInTheDocument()
    expect(screen.queryByText(/-NT\$/)).not.toBeInTheDocument()
  })

  it('says so when the opened document is no longer shared', () => {
    window.history.replaceState(null, '', '/s/prog#doc-change-99')
    render(<ProgressView masthead={{ caseName: '林宅', address: '', period: '' }} token="prog" progress={progress} onUpdated={() => {}} />)
    expect(screen.getByText('找不到這份文件，可能已被設計師收回。')).toBeInTheDocument()
  })
})

describe('change order reply', () => {
  const pending = changeOrder({ status: 'sent', decidedAt: null, decidedBy: '', signed: false, photoIds: [11, 12] })

  it('switches between agreeing and disagreeing with one name field at a time', async () => {
    const onUpdated = vi.fn()
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => Promise.resolve(new Response(JSON.stringify({ kind: 'change_order' }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
    vi.stubGlobal('fetch', fetchMock)
    render(<ChangeOrderView token="co" order={pending} onUpdated={onUpdated} />)

    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王大明' } })
    fireEvent.click(screen.getByRole('button', { name: '我不同意' }))

    expect(screen.queryByRole('button', { name: '我同意這份變更' })).not.toBeInTheDocument()
    expect(screen.getAllByLabelText('您的姓名')).toHaveLength(1)
    const form = screen.getByRole('form', { name: '不同意這份變更' })
    expect(within(form).getByLabelText('您的姓名')).toHaveValue('王大明')

    fireEvent.click(within(form).getByRole('button', { name: '改回同意' }))
    expect(screen.getByRole('button', { name: '我同意這份變更' })).toBeInTheDocument()
    expect(screen.getAllByLabelText('您的姓名')).toHaveLength(1)
    expect(screen.getByLabelText('您的姓名')).toHaveValue('王大明')

    fireEvent.click(screen.getByRole('button', { name: '我不同意' }))
    fireEvent.change(screen.getByLabelText('不同意的原因'), { target: { value: '太貴了' } })
    fireEvent.click(screen.getByRole('button', { name: '送出不同意' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ name: '王大明', reason: '太貴了' })
    vi.unstubAllGlobals()
  })

  it('opens site photos in an in-page viewer instead of a new tab', () => {
    render(<ChangeOrderView token="co" order={pending} onUpdated={() => {}} />)

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '放大第 2 張現場照片' }))
    const viewer = screen.getByRole('dialog', { name: '現場照片（2／2）' })
    expect(within(viewer).getByRole('img')).toHaveAttribute('src', '/api/share/co/photos/12')
    fireEvent.click(within(viewer).getByRole('button', { name: '下一張' }))
    expect(screen.getByRole('dialog', { name: '現場照片（1／2）' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('change order decision feedback', () => {
  const pending = changeOrder({ status: 'sent', decidedAt: null, decidedBy: '', signed: false, photoIds: [], extraDays: 2 })

  function Harness({ initial }: { initial: ChangeOrder }) {
    const [view, setView] = useState<{ order: ChangeOrder; finishOn: string }>({ order: initial, finishOn: '2026-12-20' })
    return (
      <ChangeOrderView
        token="co"
        order={view.order}
        finishOn={view.finishOn}
        onUpdated={(next) => setView({ order: next.changeOrder ?? view.order, finishOn: next.case.finishOn ?? '' })}
      />
    )
  }

  function respondWith(order: ChangeOrder, finishOn: string) {
    const body: ShareView = { kind: 'change_order', case: { name: '王宅', address: '', clientName: '王先生', finishOn }, changeOrder: order }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))))
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('confirms an approval was sent and shows the new finish date', async () => {
    const context = { scale: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn() }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,c2ln')
    respondWith({ ...pending, status: 'approved', decidedBy: '王大明', decidedAt: '2026-12-13T09:56:19Z', signed: true }, '2026-12-22')
    render(<Harness initial={pending} />)

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王大明' } })
    const pad = screen.getByRole('img', { name: '簽名區' })
    fireEvent.pointerDown(pad, { pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(pad, { pointerId: 1, clientX: 40, clientY: 20 })
    fireEvent.pointerUp(pad, { pointerId: 1 })
    fireEvent.click(screen.getByRole('button', { name: '我同意這份變更' }))

    const banner = await screen.findByRole('status')
    expect(banner).toHaveTextContent('已送出，設計師會收到通知')
    expect(banner).toHaveTextContent('預計完工日改為 12/22（二）')
    expect(banner.parentElement?.firstElementChild).toBe(banner)
    expect(screen.getByText(/王大明 已於/)).toHaveTextContent(/\d{2}:\d{2} 同意$/)
  })

  it('confirms a rejection was sent without a finish date', async () => {
    respondWith({ ...pending, status: 'rejected', decidedBy: '王大明', decidedAt: '2026-12-13T09:56:19Z', rejectReason: '太貴了' }, '2026-12-20')
    render(<Harness initial={pending} />)

    fireEvent.click(screen.getByRole('button', { name: '我不同意' }))
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王大明' } })
    fireEvent.click(screen.getByRole('button', { name: '送出不同意' }))

    const banner = await screen.findByRole('status')
    expect(banner).toHaveTextContent('已送出，設計師會收到通知')
    expect(banner).not.toHaveTextContent('預計完工日')
    expect(screen.getByText(/王大明 已於/)).toHaveTextContent(/\d{2}:\d{2} 退回：太貴了$/)
  })

  it('does not show the sent banner when opening an already decided change order', () => {
    render(<ChangeOrderView token="co" order={changeOrder({ extraDays: 2 })} finishOn="2026-12-22" onUpdated={() => {}} />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
