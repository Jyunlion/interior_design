import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Settlement, SettlementRecord, ShareView } from '../../api/types.ts'
import SharePage from '../../pages/SharePage.tsx'

const settlement: Settlement = {
  quote: { version: 2, subtotal: 520000, discount: 20000, total: 500000 },
  changes: [
    { number: 1, title: '追加層板', total: 30000, decidedOn: '2026-11-10' },
    { number: 2, title: '取消壁紙', total: -12000, decidedOn: '2026-11-12' },
  ],
  addedTotal: 30000,
  deductedTotal: -12000,
  contractTotal: 518000,
  payments: [{ name: '開工款', amount: 200000, paidAmount: 200000, paidOn: '2026-11-02', receiptNo: 'AB-1', retentionMonths: 0 }],
  paidTotal: 200000,
  balance: 318000,
  retention: [{ name: '保固金', amount: 13000, paidAmount: 0, paidOn: '', receiptNo: '', retentionMonths: 12 }],
  retentionHeld: 13000,
  dueNow: 305000,
  designFees: [{ name: '設計費', amount: 60000, paidAmount: 60000, paidOn: '2026-10-01', receiptNo: '', retentionMonths: 0 }],
  designFeeTotal: 60000,
  designPaidTotal: 60000,
  designBalance: 0,
}

const record: SettlementRecord = {
  id: 5,
  caseId: 1,
  version: 1,
  settlement,
  issuedAt: '2026-12-01T02:00:00Z',
  confirmedAt: null,
  confirmedBy: '',
  signed: false,
  superseded: false,
  changed: false,
  shareToken: '',
}

function view(patch: Partial<SettlementRecord> = {}): ShareView {
  return { kind: 'settlement', case: { name: '王先生 信義區住宅', address: '', clientName: '王先生' }, settlement: { ...record, ...patch } }
}

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

function renderShare(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal('fetch', fetchMock)
  render(
    <MemoryRouter initialEntries={['/s/abc']}>
      <Routes>
        <Route path="/s/:token" element={<SharePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SettlementView', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists the business tax in the contract section when the quote was taxed', async () => {
    const taxed = { ...settlement, quote: { version: 2, subtotal: 520000, discount: 20000, tax: 25000, total: 525000 } }
    renderShare(vi.fn(() => Promise.resolve(jsonResponse(view({ settlement: taxed })))))
    expect(await screen.findByText('營業稅 5%')).toBeInTheDocument()
    expect(screen.getByText('合約金額（含稅）')).toBeInTheDocument()
    expect(screen.getAllByText('NT$ 525,000')).not.toHaveLength(0)
  })

  it('lets the client question the amount instead of signing, and shows the answer there', async () => {
    const asked = { id: 3, caseId: 1, location: '', description: '拆除費不是五萬？', requester: '王先生', status: 'declined' as const, reply: '含清運', changeOrderId: null, createdAt: '2026-12-02T02:00:00Z', resolvedAt: null, photoIds: [], sourceKind: 'settlement' as const, sourceId: 5 }
    const fetchMock = vi.fn((_: RequestInfo | URL, init?: RequestInit) =>
      Promise.resolve(jsonResponse({ ...view(), questions: { canAsk: true, items: init?.method === 'POST' ? [asked] : [] } })))
    renderShare(fetchMock)
    fireEvent.click(await screen.findByRole('button', { name: '金額有疑問，先問設計師' }))
    const form = screen.getByRole('form', { name: '簽名前想問的' })
    fireEvent.change(within(form).getByLabelText('想問什麼'), { target: { value: '拆除費不是五萬？' } })
    fireEvent.change(within(form).getByLabelText('您的姓名'), { target: { value: '王先生' } })
    fireEvent.click(within(form).getByRole('button', { name: '送給設計師' }))
    expect(await screen.findByText('設計師回覆：含清運')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '我確認結算金額' })).toBeInTheDocument()
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toContain('/api/share/abc/requests')
  })

  it('does not take questions on a signed settlement', async () => {
    renderShare(vi.fn(() => Promise.resolve(jsonResponse({ ...view({ confirmedAt: '2026-12-02T02:00:00Z', confirmedBy: '王先生' }), questions: { canAsk: false, items: [] } }))))
    expect(await screen.findByText(/王先生 已於/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /疑問/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /有地方要改/ })).not.toBeInTheDocument()
  })

  it('shows the contract, change orders, payments and balance and lets the client sign', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      scale: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,c2ln')
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/confirm')) {
        expect(JSON.parse(String(init?.body))).toEqual({ name: '王大明', signature: 'data:image/png;base64,c2ln', seen: [] })
        return Promise.resolve(jsonResponse(view({ confirmedAt: '2026-12-02T03:00:00Z', confirmedBy: '王大明', signed: true })))
      }
      return Promise.resolve(jsonResponse(view()))
    })
    renderShare(fetchMock)

    expect(await screen.findByText('完工結算單')).toBeInTheDocument()
    expect(screen.getByText('優惠折扣')).toBeInTheDocument()
    expect(screen.getByText('變更單 #1 追加層板')).toBeInTheDocument()
    expect(screen.getAllByText('+NT$ 30,000')).toHaveLength(2)
    expect(screen.getAllByText('-NT$ 12,000')).toHaveLength(2)
    expect(screen.getAllByText('NT$ 518,000')).not.toHaveLength(0)
    expect(screen.getByText('2026/11/02 收款・發票／收據 AB-1')).toBeInTheDocument()
    expect(screen.getAllByText('NT$ 305,000')).not.toHaveLength(0)
    expect(screen.getByText('設計費（另計，不含在工程款）')).toBeInTheDocument()
    expect(screen.queryByText('代墊款（另計，不含在工程款）')).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王大明' } })
    const pad = screen.getByRole('img', { name: '簽名區' })
    fireEvent.pointerDown(pad, { pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(pad, { pointerId: 1, clientX: 40, clientY: 20 })
    fireEvent.pointerUp(pad, { pointerId: 1 })
    fireEvent.click(screen.getByRole('button', { name: '我確認結算金額' }))
    expect(await screen.findByText(/王大明 已於 .* 確認這份結算單/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '王大明 的簽名' })).toHaveAttribute('src', '/api/share/abc/signature')
  })

  it('opens with the amount to pay and how it adds up, with the details folded until printing', async () => {
    renderShare(vi.fn(() => Promise.resolve(jsonResponse(view()))))
    const summary = await screen.findByRole('region', { name: '本次應付尾款' })
    expect(summary).toHaveTextContent('本次應付尾款NT$ 305,000')
    expect(summary).toHaveTextContent('工程合約NT$ 500,000')
    expect(summary).toHaveTextContent('－已收NT$ 200,000')
    expect(summary).toHaveTextContent('－保留款，之後再結NT$ 13,000')
    expect(summary.compareDocumentPosition(screen.getByRole('button', { name: '我確認結算金額' }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    const folds = [...document.querySelectorAll('.statement details')]
    expect(folds.length).toBeGreaterThanOrEqual(3)
    folds.forEach((fold) => expect(fold).not.toHaveAttribute('open'))
    act(() => void window.dispatchEvent(new Event('beforeprint')))
    folds.forEach((fold) => expect(fold).toHaveAttribute('open'))
  })

  it('holds confirmation while the designer updates the numbers', async () => {
    renderShare(vi.fn(() => Promise.resolve(jsonResponse(view({ changed: true })))))
    expect(await screen.findByText('結算單內容已有更新，請等設計師傳送新版連結後再確認。')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '我確認結算金額' })).not.toBeInTheDocument()
  })

  it('lists advances in their own section, apart from construction totals', async () => {
    const withAdvances: Settlement = {
      ...settlement,
      advances: [
        { spentOn: '2026-11-20', payee: '全國電子', note: '冰箱', amount: 32000 },
        { spentOn: '2026-12-01', payee: '燈飾店', note: '', amount: 6000 },
      ],
      advancePayments: [{ name: '代墊款', amount: 32000, paidAmount: 32000, paidOn: '2026-12-01', receiptNo: '', retentionMonths: 0 }],
      advanceTotal: 38000,
      advancePaidTotal: 32000,
      advanceBalance: 6000,
    }
    renderShare(vi.fn(() => Promise.resolve(jsonResponse({ ...view(), settlement: { ...record, settlement: withAdvances } }))))
    expect(await screen.findByText('代墊款（另計，不含在工程款）')).toBeInTheDocument()
    expect(screen.getByText('全國電子 冰箱')).toBeInTheDocument()
    expect(screen.getAllByText('NT$ 38,000')).not.toHaveLength(0)
    expect(screen.getByRole('region', { name: '本次應付尾款' })).toHaveTextContent('另計：代墊款尚餘NT$ 6,000')
    expect(screen.getByText('已收 代墊款')).toBeInTheDocument()
  })

  it('lets the client report the final transfer from a confirmed settlement and then shows the waiting status', async () => {
    const studio = { name: '', phone: '', lineId: '', address: '', bankName: '國泰世華', bankAccount: '123-456', accountName: '王設計' }
    const confirmed = { confirmedAt: '2026-12-02T03:00:00Z', confirmedBy: '王大明' }
    const open = { lines: [{ name: '第二期', due: 150000, reported: 0 }, { name: '尾款', due: 50000, reported: 0 }], reportable: 200000, reported: 0 }
    const after = { lines: [{ name: '第二期', due: 150000, reported: 150000 }, { name: '尾款', due: 50000, reported: 50000 }], reportable: 0, reported: 200000 }
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/transfer')) {
        expect(JSON.parse(String(init?.body))).toMatchObject({ amount: 200000, accountLast5: '54321' })
        return Promise.resolve(jsonResponse({ ...view(confirmed), studio, settlementTransfer: after }))
      }
      return Promise.resolve(jsonResponse({ ...view(confirmed), studio, settlementTransfer: open }))
    })
    renderShare(fetchMock)

    expect(await screen.findByText('第二期')).toBeInTheDocument()
    expect(screen.queryByText(/LINE/)).not.toBeInTheDocument()
    expect(screen.getByText('匯款後請按下方「我已匯款」，填好金額就會通知設計師。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '我已匯款' }))
    expect(screen.getByLabelText('匯款金額')).toHaveValue('200000')
    fireEvent.change(screen.getByLabelText('您的帳號末五碼（選填）'), { target: { value: '54321' } })
    fireEvent.click(screen.getByRole('button', { name: '送出匯款回報' }))
    expect(await screen.findByText('已回報匯款・等待設計師確認：您已回報匯款 NT$ 200,000')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '我已匯款' })).not.toBeInTheDocument()
  })

  it('asks the client to confirm first and waits for a payment request before offering the report', async () => {
    const studio = { name: '', phone: '', lineId: '', address: '', bankName: '', bankAccount: '123-456', accountName: '' }
    renderShare(vi.fn(() => Promise.resolve(jsonResponse({ ...view(), studio }))))
    expect(await screen.findByText('設計師傳請款給您後，匯款完成就能在這裡按「我已匯款」。')).toBeInTheDocument()
    expect(screen.queryByText(/末五碼/)).not.toBeInTheDocument()
  })

  it('tells the client the report button appears once the designer requests the payment', async () => {
    const confirmed = view({ confirmedAt: '2026-12-02T03:00:00Z', confirmedBy: '王大明' })
    renderShare(vi.fn(() => Promise.resolve(jsonResponse({ ...confirmed, settlementTransfer: { lines: [], reportable: 0, reported: 0 } }))))
    expect(await screen.findByText('設計師傳請款給您後，匯款完成就能在這裡按「我已匯款」。')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '我已匯款' })).not.toBeInTheDocument()
  })

  describe('after the client paid', () => {
    const studio = { name: '', phone: '', lineId: '', address: '', bankName: '國泰世華', bankAccount: '123-456', accountName: '' }
    const signed = { confirmedAt: '2026-12-02T03:00:00Z', confirmedBy: '王大明' }
    const noBills = { lines: [], reportable: 0, reported: 0 }
    const payment = { name: '尾款', amount: 305000, paidOn: '2026-12-09', receiptNo: 'AB-2' }

    function show(patch: Partial<SettlementRecord>, transfer: ShareView['settlementTransfer'] = noBills) {
      renderShare(vi.fn(() => Promise.resolve(jsonResponse({ ...view({ ...signed, ...patch }), studio, settlementTransfer: transfer }))))
    }

    it('says it is paid, folds the signed copy away and stops asking for money', async () => {
      show({ paid: { payments: [payment], total: 305000, due: 0, retentionHeld: 13000 } })
      const card = await screen.findByRole('region', { name: '已付清' })
      expect(card.querySelector('.settlement-paid__amount')).toHaveTextContent('一共付了NT$ 565,000')
      expect(card).toHaveTextContent('結算前已付NT$ 260,000')
      expect(card).toHaveTextContent('NT$ 305,000')
      expect(card).toHaveTextContent('2026/12/09 收款')
      expect(card).toHaveTextContent('保留款，日後再付驗收後 12 個月NT$ 13,000')
      expect(screen.queryByText('123-456')).not.toBeInTheDocument()
      expect(screen.queryByText(/我已匯款/)).not.toBeInTheDocument()
      const fold = screen.getByRole('region', { name: '簽名的結算單' })
      expect(fold.querySelector('details')).not.toHaveAttribute('open')
      expect(fold).toHaveTextContent('本次應付尾款結算當時的金額，已付清NT$ 305,000')
    })

    it('opens the signed copy for printing', async () => {
      show({ paid: { payments: [payment], total: 305000, due: 0 } })
      const fold = (await screen.findByRole('region', { name: '簽名的結算單' })).querySelector('details')
      act(() => void window.dispatchEvent(new Event('beforeprint')))
      expect(fold).toHaveAttribute('open')
    })

    it('shows what is left after a partial payment and keeps the account', async () => {
      show({ paid: { payments: [{ ...payment, amount: 100000 }], total: 100000, due: 205000 } })
      const card = await screen.findByRole('region', { name: '尾款還剩' })
      expect(card).toHaveTextContent('NT$ 205,000')
      expect(card).toHaveTextContent('已付尾款')
      expect(screen.getByText('結算當時的金額，還剩 NT$ 205,000')).toBeInTheDocument()
      expect(screen.getByText('123-456')).toBeInTheDocument()
    })

    it('keeps the account while a retention bill is still open', async () => {
      show({ paid: { payments: [payment], total: 305000, due: 0, retentionHeld: 13000 } }, { lines: [{ name: '保固金', due: 13000, reported: 0 }], reportable: 13000, reported: 0 })
      expect(await screen.findByText('123-456')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '我已匯款' })).toBeInTheDocument()
    })

    it('does not say everything is paid while another fee is open', async () => {
      show({ paid: { payments: [payment], total: 305000, due: 0, advanceDue: 6000 } })
      expect(await screen.findByRole('region', { name: '尾款已付清' })).toHaveTextContent('代墊款尚餘NT$ 6,000')
    })

    it('holds the account back when the content changed after signing', async () => {
      show({ changed: true })
      expect(await screen.findByText('簽名後內容有變動，設計師會傳新版結算單給您。')).toBeInTheDocument()
      expect(screen.queryByText('123-456')).not.toBeInTheDocument()
    })
  })
})
