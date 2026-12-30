import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PaymentMilestone, ShareOtherDue, ShareView, Studio } from '../../api/types.ts'
import { SharedPageContext } from '../../lib/sharedPage.ts'
import PaymentView from './PaymentView.tsx'

const caseInfo = { name: '王宅', address: '', clientName: '王先生' }

const studio: Studio = {
  name: '木森設計',
  phone: '',
  lineId: '',
  taxId: '',
  address: '',
  bankName: '國泰世華 013',
  bankAccount: '012-345-678',
  accountName: '木森設計',
  targetMarginPercent: 0,
}

const requested: PaymentMilestone = {
  id: 1,
  caseId: 1,
  position: 1,
  name: '第 2 期',
  amount: 400000,
  requestedAt: '2026-12-11T02:00:00Z',
  dueOn: '2026-12-18',
  paidAt: null,
  paidRecordedAt: null,
  paidAmount: 0,
  receiptNo: '',
  status: 'requested',
  shareToken: 'pay',
  adjustments: [],
}

const biggest = (container: HTMLElement) => container.querySelector('.share-page__amount')?.textContent?.replaceAll('\u00a0', ' ')
const legend = () => [...document.querySelectorAll('.tape-legend > div')].map((row) => row.textContent?.replaceAll('\u00a0', ' '))

const bills = () => screen.getByRole('list', { name: '這次要付的每一筆' })

describe('PaymentView', () => {
  it('draws what was paid, is due now and is left on one tape and folds the full schedule', () => {
    const installments = {
      planned: false,
      current: 1,
      lines: [
        { name: '第 1 期', amount: 300000, status: 'paid' as const, paidOn: '2026-12-01', paidAmount: 300000 },
        { name: '第 2 期', amount: 400000, status: 'requested' as const, dueOn: '2026-12-18' },
        { name: '第 3 期', amount: 300000, status: 'pending' as const },
      ],
      paid: 300000,
      thisTime: 400000,
      after: 300000,
    }
    const { container } = render(<PaymentView payment={requested} caseInfo={caseInfo} installments={installments} />)
    expect(biggest(container)).toBe('NT$ 400,000')
    expect(screen.getByRole('img', { name: '工程款各期：第 1 期已付、第 2 期這次要付、第 3 期還沒請款' })).toBeInTheDocument()
    expect(legend()).toEqual(['已付NT$ 300,000', '這次要付NT$ 400,000', '還沒請款NT$ 300,000'])
    const schedule = screen.getByRole('region', { name: '工程款分期' })
    expect(schedule.querySelector('details')).not.toHaveAttribute('open')
    expect(schedule.querySelector('[aria-current="step"]')).toHaveTextContent('第 2 期本期待付款')
    expect(schedule).toHaveTextContent('未請款')
  })

  it('explains a transfer report the designer removed', () => {
    const dismissedReport = { amount: 30000, transferredOn: '2026-12-09', reportedAt: '2026-12-09T02:00:00Z', reason: '金額不符', dismissedAt: '2026-12-11T02:00:00Z' }
    render(<PaymentView payment={{ ...requested, dismissedReport }} caseInfo={caseInfo} />)
    expect(screen.getByRole('status')).toHaveTextContent('設計師尚未確認您 12/9 回報的 NT$ 30,000：金額不符。如已匯款，請按「重新回報」並附上轉帳截圖')
  })

  it('lists change-order deltas absorbed by this milestone in the same wording as the progress link', () => {
    const adjustments = [
      { changeOrderId: 11, changeOrderNumber: 1, changeOrderTitle: '取消天花板', amount: -4000 },
      { changeOrderId: 11, changeOrderNumber: 1, changeOrderTitle: '取消天花板', amount: -2900 },
      { changeOrderId: 12, changeOrderNumber: 2, changeOrderTitle: '加做書櫃', amount: 12000 },
      { changeOrderId: 13, changeOrderNumber: 3, changeOrderTitle: '改燈具', amount: 0 },
    ]
    render(<PaymentView payment={{ ...requested, adjustments }} caseInfo={caseInfo} />)
    const list = screen.getByRole('list', { name: '本期含的變更單' })
    expect(list).toHaveTextContent('含變更單 #1 減 NT$ 6,900')
    expect(list).toHaveTextContent('含變更單 #2 加 NT$ 12,000')
    expect(list).not.toHaveTextContent('#3')
  })

  it('shows no change-order list without adjustments', () => {
    render(<PaymentView payment={requested} caseInfo={caseInfo} />)
    expect(screen.queryByRole('list', { name: '本期含的變更單' })).toBeNull()
  })

  it('asks the client to pay by the due date', () => {
    render(<PaymentView payment={requested} caseInfo={caseInfo} />)
    expect(screen.getByText('請於 12/18（五）前付款')).toBeTruthy()
  })

  it('reminds politely once overdue', () => {
    render(<PaymentView payment={{ ...requested, status: 'overdue' }} caseInfo={caseInfo} />)
    expect(screen.getByText('付款期限為 12/18（五），若已匯款請按「我已匯款」告訴設計師，謝謝您')).toBeTruthy()
  })

  it('drops the deadline once paid', () => {
    render(
      <PaymentView
        payment={{ ...requested, dueOn: undefined, status: 'paid', paidAt: '2026-12-15T02:00:00Z', paidAmount: 400000 }}
        caseInfo={caseInfo}
      />,
    )
    expect(screen.queryByText(/前付款/)).toBeNull()
  })

  it('thanks the client for a part payment and shows what is still due with the receipt', () => {
    render(
      <PaymentView
        payment={{ ...requested, status: 'partial', paidAmount: 300000, payments: [{ id: 1, paidOn: '2026-12-15', amount: 300000, receiptNo: 'AB-1' }] }}
        caseInfo={caseInfo}
      />,
    )
    expect(document.querySelector('.share-page__amount')).toHaveTextContent('NT$ 100,000')
    expect(screen.getByText('這期 NT$ 400,000，已收到您 NT$ 300,000，謝謝您！')).toBeTruthy()
    expect(screen.getByText('部分收款')).toBeTruthy()
    expect(screen.getByRole('region', { name: '收款收據' })).toHaveTextContent('收款日期 2026/12/15')
    expect(screen.getByText('（NT$ 300,000）')).toBeTruthy()
  })

  it('shows how the client paid on the receipt, with the account last 5 digits they gave', () => {
    const paid = { ...requested, status: 'paid' as const, paidAt: '2026-12-15T02:00:00Z', paidAmount: 400000 }
    const { unmount } = render(
      <PaymentView payment={{ ...paid, payments: [{ id: 1, paidOn: '2026-12-15', amount: 400000, receiptNo: '', method: 'transfer', accountLast5: '12345' }] }} caseInfo={caseInfo} />,
    )
    expect(screen.getByRole('region', { name: '收款收據' })).toHaveTextContent('付款方式 匯款（末五碼 12345）')
    unmount()
    render(
      <PaymentView
        payment={{
          ...paid,
          payments: [
            { id: 1, paidOn: '2026-12-14', amount: 100000, receiptNo: '', method: 'cash' },
            { id: 2, paidOn: '2026-12-15', amount: 300000, receiptNo: '', method: '' },
          ],
        }}
        caseInfo={caseInfo}
      />,
    )
    const history = screen.getByRole('list', { name: '分次收款' })
    expect(history).toHaveTextContent('2026/12/14 收 NT$ 100,000・現金')
    expect(history).not.toHaveTextContent('2026/12/15 收 NT$ 300,000・')
    expect(screen.queryByText(/^付款方式/)).toBeNull()
  })

  it('calls a requested payment 待付款 instead of 已請款', () => {
    render(<PaymentView payment={{ ...requested, status: 'overdue' }} caseInfo={caseInfo} />)
    expect(screen.getByText('待付款')).toBeTruthy()
    expect(screen.queryByText('已請款')).toBeNull()
  })

  describe('transfer report', () => {
    afterEach(() => vi.unstubAllGlobals())

    const report = { id: 9, amount: 400000, transferredOn: '2026-12-12', accountLast5: '12345', note: '', reportedBy: '王先生', reportedAt: '2026-12-12T03:00:00Z' }

    it('lets the client report a transfer prefilled with what is due', async () => {
      const reportedView: ShareView = { kind: 'payment', case: caseInfo, payment: { ...requested, transferReports: [report] } }
      const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        expect(String(input)).toBe('/api/share/pay/transfer')
        expect(JSON.parse(String(init?.body))).toEqual({ amount: 400000, transferredOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), accountLast5: '12345', note: '', photoIds: [], bills: [] })
        return Promise.resolve(new Response(JSON.stringify(reportedView), { status: 201, headers: { 'Content-Type': 'application/json' } }))
      })
      vi.stubGlobal('fetch', fetchMock)
      const onUpdated = vi.fn()
      render(<PaymentView payment={requested} caseInfo={caseInfo} token="pay" onUpdated={onUpdated} />)

      fireEvent.click(screen.getByRole('button', { name: '我已匯款' }))
      expect(screen.getByLabelText('匯款金額')).toHaveValue('400000')
      fireEvent.change(screen.getByLabelText('您的帳號末五碼（選填）'), { target: { value: '12-34' } })
      expect(screen.getByLabelText('您的帳號末五碼（選填）')).toHaveValue('1234')
      fireEvent.click(screen.getByRole('button', { name: '送出匯款回報' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('帳號末五碼請填 5 位數字')
      expect(fetchMock).not.toHaveBeenCalled()

      fireEvent.change(screen.getByLabelText('您的帳號末五碼（選填）'), { target: { value: '12345' } })
      fireEvent.click(screen.getByRole('button', { name: '送出匯款回報' }))
      await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(reportedView))
    })

    it('lets the client report again with a transfer screenshot after a dismissal', async () => {
      const dismissedReport = { amount: 400000, transferredOn: '2026-12-09', reportedAt: '2026-12-09T02:00:00Z', reason: '尚未收到這筆款項', dismissedAt: '2026-12-11T02:00:00Z' }
      const reportedView: ShareView = { kind: 'payment', case: caseInfo, payment: { ...requested, transferReports: [{ ...report, photoId: 7 }] } }
      const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input) === '/api/share/pay/transfer-photos') {
          expect(init?.body).toBeInstanceOf(FormData)
          return Promise.resolve(new Response(JSON.stringify({ id: 7 }), { status: 201, headers: { 'Content-Type': 'application/json' } }))
        }
        expect(String(input)).toBe('/api/share/pay/transfer')
        expect(JSON.parse(String(init?.body))).toMatchObject({ amount: 400000, photoIds: [7] })
        return Promise.resolve(new Response(JSON.stringify(reportedView), { status: 201, headers: { 'Content-Type': 'application/json' } }))
      })
      vi.stubGlobal('fetch', fetchMock)
      const onUpdated = vi.fn()
      render(<PaymentView payment={{ ...requested, status: 'overdue', dismissedReport }} caseInfo={caseInfo} token="pay" onUpdated={onUpdated} />)

      expect(screen.getByText('付款期限為 12/18（五），若已匯款請按「重新回報」告訴設計師，謝謝您')).toBeTruthy()
      expect(screen.queryByRole('button', { name: '我已匯款' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: '重新回報（可附轉帳截圖）' }))
      const screenshot = new File(['png'], 'transfer.png', { type: 'image/png' })
      fireEvent.change(screen.getByLabelText('拍照或選截圖'), { target: { files: [screenshot] } })
      expect(await screen.findByAltText('轉帳截圖')).toHaveAttribute('src', expect.stringContaining('/api/share/pay/photos/7'))
      expect(screen.queryByLabelText('拍照或選截圖')).toBeNull()
      await waitFor(() => expect(screen.getByRole('button', { name: '送出匯款回報' })).toBeEnabled())
      fireEvent.click(screen.getByRole('button', { name: '送出匯款回報' }))
      await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(reportedView))
    })

    it('points to the 我已匯款 button instead of asking for the account digits on LINE', () => {
      render(<PaymentView payment={requested} caseInfo={caseInfo} studio={studio} token="pay" onUpdated={vi.fn()} />)
      expect(screen.getByText('匯款後請按下方「我已匯款」，填好金額就會通知設計師。')).toBeInTheDocument()
      expect(screen.queryByText(/LINE 告訴設計師/)).toBeNull()
      expect(screen.getByText('待付款')).toBeInTheDocument()
    })

    it('shows the reported transfer instead of the deadline', () => {
      render(<PaymentView payment={{ ...requested, status: 'overdue', transferReports: [report] }} caseInfo={caseInfo} studio={studio} token="pay" onUpdated={vi.fn()} />)
      expect(screen.getByText('已回報匯款・等待設計師確認')).toHaveClass('badge--received')
      expect(screen.queryByText('待付款')).toBeNull()
      expect(screen.queryByText(/我已匯款」/)).toBeNull()
      expect(screen.queryByText(/LINE 告訴設計師/)).toBeNull()
      expect(screen.getByText('您已回報匯款 NT$ 400,000（等待設計師確認）')).toBeTruthy()
      expect(screen.queryByText(/付款期限/)).toBeNull()
      expect(screen.queryByText(/本期尚差/)).toBeNull()
      expect(screen.queryByRole('button', { name: '我已匯款' })).toBeNull()
      expect(screen.queryByRole('button', { name: '還有另一筆匯款要回報' })).toBeNull()
      expect(screen.getByRole('button', { name: '填錯了？再回報一次' })).toBeInTheDocument()
    })

    it('keeps the deadline and says what is still due after a partial report', () => {
      render(<PaymentView payment={{ ...requested, transferReports: [{ ...report, amount: 100000 }, { ...report, id: 10, amount: 50000 }] }} caseInfo={caseInfo} studio={studio} token="pay" onUpdated={vi.fn()} />)
      expect(screen.getByText('待付款')).toBeInTheDocument()
      expect(screen.queryByText(/我已匯款」/)).toBeNull()
      expect(screen.getByText('您已回報匯款 NT$ 150,000（等待設計師確認）')).toBeTruthy()
      expect(screen.getByText('本期尚差 NT$ 250,000，請於 12/18（五）前付款')).toBeTruthy()
      expect(screen.getByRole('button', { name: '還有另一筆匯款要回報' })).toBeInTheDocument()
    })

    it('counts confirmed part payments and pending reports in what is still due', () => {
      render(
        <PaymentView
          payment={{ ...requested, status: 'overdue', paidAmount: 100000, transferReports: [{ ...report, amount: 150000 }] }}
          caseInfo={caseInfo}
          token="pay"
          onUpdated={vi.fn()}
        />,
      )
      expect(document.querySelector('.share-page__amount')).toHaveTextContent('NT$ 150,000')
      expect(screen.getByText('這期 NT$ 400,000，已收到您 NT$ 100,000，謝謝您！')).toBeTruthy()
      expect(screen.getByText('您已回報匯款 NT$ 150,000（等待設計師確認）')).toBeTruthy()
      expect(screen.getByText('本期尚差 NT$ 150,000，付款期限為 12/18（五），方便時再麻煩安排，謝謝您')).toBeTruthy()
    })

    it('rejects an amount above what is due', async () => {
      render(<PaymentView payment={requested} caseInfo={caseInfo} token="pay" onUpdated={vi.fn()} />)
      fireEvent.click(screen.getByRole('button', { name: '我已匯款' }))
      fireEvent.change(screen.getByLabelText('匯款金額'), { target: { value: '400001' } })
      fireEvent.click(screen.getByRole('button', { name: '送出匯款回報' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('匯款金額請填 1 元到 NT$ 400,000')
    })
  })

  describe('one transfer for several bills', () => {
    afterEach(() => vi.unstubAllGlobals())

    const signing = { ...requested, name: '簽約', label: '工程款（簽約）', amount: 123278 }
    const otherDue = { lines: [{ name: '設計費（簽約）', amount: 52259, dueOn: '2026-12-31', reportableId: 2 }], total: 175537 }

    function split() {
      return screen.getByRole('list', { name: '這筆匯款會算在' })
    }

    it('offers the total the page shows, one bill or any amount, and shows the split before sending', async () => {
      const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => Promise.resolve(new Response('{}', { status: 201, headers: { 'Content-Type': 'application/json' } })))
      vi.stubGlobal('fetch', fetchMock)
      const onUpdated = vi.fn()
      render(<PaymentView payment={signing} caseInfo={caseInfo} token="pay" onUpdated={onUpdated} otherDue={otherDue} />)
      expect(screen.getByText('可以一次匯，在這裡回報一次就好；也可以分開付。')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '我已匯款' }))

      expect(screen.getByLabelText('匯款金額')).toHaveValue('175537')
      expect(screen.getByRole('button', { name: /^全部 2 筆/ })).toHaveAttribute('aria-pressed', 'true')
      expect(split()).toHaveTextContent('工程款（簽約）NT$ 123,278設計費（簽約）NT$ 52,259')
      expect(split()).not.toHaveTextContent('還差')

      fireEvent.click(screen.getByRole('button', { name: /^只有這筆/ }))
      expect(screen.getByLabelText('匯款金額')).toHaveValue('123278')
      expect(split()).toHaveTextContent('工程款（簽約）NT$ 123,278設計費（簽約）還差 NT$ 52,259')

      fireEvent.change(screen.getByLabelText('匯款金額'), { target: { value: '175538' } })
      expect(screen.queryByRole('list', { name: '這筆匯款會算在' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: '送出匯款回報' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('匯款金額請填 1 元到 NT$ 175,537')
      expect(fetchMock).not.toHaveBeenCalled()

      fireEvent.change(screen.getByLabelText('匯款金額'), { target: { value: '150000' } })
      expect(split()).toHaveTextContent('工程款（簽約）NT$ 123,278設計費（簽約）NT$ 26,722還差 NT$ 25,537')
      fireEvent.click(screen.getByRole('button', { name: '送出匯款回報' }))
      await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
      expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({ amount: 150000, bills: [{ milestoneId: 1, amount: 123278 }, { milestoneId: 2, amount: 26722 }] })
    })

    it('reloads the page when the bills changed in the meantime', async () => {
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ error: 'content_changed', message: '款項剛更新過' }), { status: 409, headers: { 'Content-Type': 'application/json' } }))))
      const reload = vi.fn(() => Promise.resolve())
      render(
        <SharedPageContext.Provider value={{ changed: 0, reload }}>
          <PaymentView payment={signing} caseInfo={caseInfo} token="pay" onUpdated={vi.fn()} otherDue={otherDue} />
        </SharedPageContext.Provider>,
      )
      fireEvent.click(screen.getByRole('button', { name: '我已匯款' }))
      fireEvent.click(screen.getByRole('button', { name: '送出匯款回報' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('款項剛更新過')
      expect(reload).toHaveBeenCalledOnce()
    })

    const report = { id: 9, amount: 123278, transferredOn: '2026-12-12', accountLast5: '', note: '', reportedBy: '王先生', reportedAt: '2026-12-12T03:00:00Z' }

    it('counts only what is still unreported after this bill was reported', () => {
      const { container, rerender } = render(<PaymentView payment={{ ...signing, transferReports: [report] }} caseInfo={caseInfo} token="pay" onUpdated={vi.fn()} otherDue={{ ...otherDue, total: 52259 }} />)
      expect(biggest(container)).toBe('NT$ 52,259')
      expect(screen.getByText('已回報匯款・等待設計師確認')).toBeInTheDocument()
      expect(bills()).toHaveTextContent(/^設計費（簽約）NT\$\s52,259付款期限 12\/31（四）$/)
      expect(screen.queryByText('每一筆都有自己的請款連結。')).toBeNull()
      rerender(<PaymentView payment={{ ...signing, transferReports: [{ ...report, amount: 100000 }] }} caseInfo={caseInfo} token="pay" onUpdated={vi.fn()} otherDue={{ ...otherDue, total: 75537 }} />)
      expect(biggest(container)).toBe('NT$ 75,537')
      expect(bills()).toHaveTextContent(/工程款（簽約）NT\$\s23,278/)
      fireEvent.click(screen.getByRole('button', { name: '還有另一筆匯款要回報' }))
      expect(split()).toHaveTextContent('工程款（簽約）NT$ 23,278設計費（簽約）NT$ 52,259')
    })

    it('says the bill was paid in one transfer with others and asks for nothing more', () => {
      render(<PaymentView payment={{ ...signing, transferReports: [{ ...report, batchId: 9, batchTotal: 175537 }] }} caseInfo={caseInfo} token="pay" onUpdated={vi.fn()} />)
      expect(screen.getByText('您已回報匯款 NT$ 123,278（等待設計師確認），和其他款項一次匯 NT$ 175,537')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /回報/ })).toBeNull()
    })
  })

  describe('several installments billed together', () => {
    const payment = { ...requested, name: '第 2 期', amount: 509333, dueOn: '2026-12-29' }
    const installments = {
      planned: false,
      current: 0,
      lines: [
        { name: '第 1 期', amount: 441000, status: 'paid' as const, paidAmount: 441000 },
        { name: '第 2 期', amount: 509333, status: 'requested' as const, dueOn: '2026-12-29' },
        { name: '第 3 期', amount: 475833, status: 'requested' as const, dueOn: '2026-12-29' },
        { name: '保留款', amount: 475835, status: 'pending' as const, retention: true },
      ],
      paid: 441000,
      thisTime: 985166,
      after: 475835,
    }
    const otherDue = { lines: [{ name: '第 3 期', amount: 475833, dueOn: '2026-12-29', reportableId: 3 }], total: 985166 }

    it('makes the total to pay the biggest number, in the tape and in the transfer form, and lists every installment', () => {
      const { container } = render(<PaymentView payment={payment} caseInfo={caseInfo} token="pay" onUpdated={vi.fn()} installments={installments} otherDue={otherDue} />)
      expect(biggest(container)).toBe('NT$ 985,166')
      expect(screen.getByText('共 2 筆，合計')).toBeInTheDocument()
      const [this_, other] = [...bills().children]
      expect(this_).toHaveTextContent(/^第 2 期NT\$\s509,333請於 12\/29（二）前付款請款日 2026\/12\/11$/)
      expect(other).toHaveTextContent(/^第 3 期NT\$\s475,833付款期限 12\/29（二）$/)
      expect(screen.getByRole('img', { name: '工程款各期：第 1 期已付、第 2 期這次要付、第 3 期這次要付、第 4 期還沒請款' })).toBeInTheDocument()
      expect(legend()).toEqual(['已付NT$ 441,000', '這次要付NT$ 985,166', '還沒請款NT$ 475,835'])
      fireEvent.click(screen.getByRole('button', { name: '我已匯款' }))
      expect(screen.getByLabelText('匯款金額')).toHaveValue('985166')
    })

    it('counts part payments and reports waiting for the designer apart from what is due', () => {
      const lines = [installments.lines[0], { ...installments.lines[1], status: 'partial' as const, paidAmount: 9333 }, { ...installments.lines[2], transferReported: true, reportedAmount: 75833 }, installments.lines[3]]
      const { container } = render(
        <PaymentView payment={{ ...payment, status: 'partial', paidAmount: 9333 }} caseInfo={caseInfo} installments={{ ...installments, lines, paid: 450333, thisTime: 975833 }} otherDue={{ lines: [{ ...otherDue.lines[0], amount: 400000 }], total: 900000 }} />,
      )
      expect(biggest(container)).toBe('NT$ 900,000')
      expect(legend()).toEqual(['已付NT$ 450,333', '已回報，等設計師確認NT$ 75,833', '這次要付NT$ 900,000', '還沒請款NT$ 475,835'])
      expect(screen.getByRole('img', { name: /第 2 期已付一部分，剩下的這次要付、第 3 期已回報匯款、/ })).toBeInTheDocument()
    })

    it('names the share of this contract when the design fee is billed with it', () => {
      const { container } = render(<PaymentView payment={payment} caseInfo={caseInfo} installments={{ ...installments, thisTime: 509333, lines: [installments.lines[1]] }} otherDue={{ lines: [{ name: '設計費（簽約）', amount: 52259, dueOn: '2026-12-31' }], total: 561592 }} />)
      expect(biggest(container)).toBe('NT$ 561,592')
      expect(legend()).toContain('這次的工程款NT$ 509,333')
      expect(legend().join()).not.toContain('這次要付')
    })

    it('shows the receipt amount of a paid installment smaller than what is still to pay', () => {
      const paid = { ...payment, status: 'paid' as const, paidAt: '2026-12-15T02:00:00Z', paidAmount: 509333 }
      const { container, rerender } = render(<PaymentView payment={paid} caseInfo={caseInfo} otherDue={{ ...otherDue, total: 475833 }} />)
      expect(biggest(container)).toBe('NT$ 475,833')
      expect(screen.getByText('已收款')).toBeInTheDocument()
      rerender(<PaymentView payment={paid} caseInfo={caseInfo} />)
      expect(biggest(container)).toBe('NT$ 509,333')
      expect(screen.queryByText('這次要付')).toBeNull()
    })
  })

  describe('this bill is settled and others are still open', () => {
    afterEach(() => vi.unstubAllGlobals())

    const paid = { ...requested, name: '簽約', label: '工程款（簽約）', status: 'paid' as const, paidAt: '2026-12-15T02:00:00Z', paidAmount: 400000 }
    const other = { name: '第 3 期', amount: 475833, dueOn: '2026-12-29', reportableId: 3 }
    const fee = { name: '設計費（簽約）', amount: 52259, dueOn: '2026-12-31', reportableId: 4 }

    function open(payment: PaymentMilestone, lines: ShareOtherDue['lines'], onUpdated = vi.fn()) {
      return render(<PaymentView payment={payment} caseInfo={caseInfo} studio={studio} token="pay" onUpdated={onUpdated} otherDue={{ lines, total: lines.reduce((sum, { amount }) => sum + amount, 0) }} />)
    }

    it('still shows where to send the money and reports it on the open bill', async () => {
      const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => Promise.resolve(new Response('{}', { status: 201, headers: { 'Content-Type': 'application/json' } })))
      vi.stubGlobal('fetch', fetchMock)
      const onUpdated = vi.fn()
      open(paid, [other], onUpdated)
      expect(screen.getByRole('region', { name: '匯款帳號' })).toHaveTextContent('012-345-678')
      expect(screen.getAllByRole('region').map((region) => region.getAttribute('aria-label'))).toEqual(['匯款帳號', '收款收據'])
      expect(screen.queryByText('每一筆都有自己的請款連結。')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: '我已匯款' }))
      expect(screen.getByLabelText('匯款金額')).toHaveValue('475833')
      expect(screen.getByRole('list', { name: '這筆匯款會算在' })).toHaveTextContent('第 3 期NT$ 475,833')
      fireEvent.click(screen.getByRole('button', { name: '送出匯款回報' }))
      await waitFor(() => expect(onUpdated).toHaveBeenCalled())
      expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({ amount: 475833, bills: [{ milestoneId: 3, amount: 475833 }] })
      expect(screen.getByRole('status')).toHaveTextContent('已回報匯款 NT$ 475,833，等待設計師確認')
    })

    it('names the first open bill, not this one, when only one of several was paid', () => {
      open(paid, [other, fee])
      expect(screen.getByText('可以一次匯，在這裡回報一次就好；也可以分開付。')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '我已匯款' }))
      expect(screen.getByRole('button', { name: /^全部 2 筆/ })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('button', { name: /^只有第 3 期/ })).toBeInTheDocument()
    })

    it('offers the same once this bill is reported in full, next to correcting that report', () => {
      const report = { id: 9, amount: 400000, transferredOn: '2026-12-12', accountLast5: '', note: '', reportedBy: '王先生', reportedAt: '2026-12-12T03:00:00Z' }
      open({ ...requested, transferReports: [report] }, [other])
      expect(screen.getByRole('button', { name: '填錯了？再回報一次' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '我已匯款' }))
      expect(screen.getByLabelText('匯款金額')).toHaveValue('475833')
    })

    it('keeps the account without the button when the open bill cannot be reported again', () => {
      open(paid, [{ ...other, reportableId: undefined }])
      expect(screen.getByRole('region', { name: '匯款帳號' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '我已匯款' })).toBeNull()
      expect(screen.queryByText(/請按下方「我已匯款」/)).toBeNull()
    })
  })

  it('names the contract on the bill, the receipt and the schedule, and mentions the design credit once', () => {
    const installments = {
      planned: false,
      current: 0,
      lines: [{ name: '簽約', amount: 195300, status: 'partial' as const, paidAmount: 5300, dueOn: '2026-12-29' }],
      paid: 5300,
      thisTime: 190000,
      after: 0,
      designCredit: 60000,
    }
    const signing = { ...requested, name: '簽約', label: '工程款（簽約）', kind: 'construction' as const, amount: 195300, paidAmount: 5300 }
    const { rerender } = render(<PaymentView payment={signing} caseInfo={caseInfo} installments={installments} />)
    expect(screen.getByText('工程款（簽約）')).toBeInTheDocument()
    expect(screen.getByText('茲收到 王先生「王宅」工程款（簽約）')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '工程款分期' })).toBeInTheDocument()
    expect(screen.getAllByText(/扣掉設計費/)).toHaveLength(1)
    expect(screen.getByText('工程合約總額已先扣掉設計費 NT$ 60,000，這裡的金額都是扣完後的。')).toBeInTheDocument()

    rerender(<PaymentView payment={{ ...signing, label: '設計費（簽約）', kind: 'design' }} caseInfo={caseInfo} installments={{ ...installments, designCredit: undefined }} />)
    expect(screen.getByText('設計費（簽約）')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '設計費分期' })).toBeInTheDocument()
    expect(screen.queryByText(/扣掉設計費/)).toBeNull()
  })

  it('says so when the designer changed the due date after requesting', () => {
    render(<PaymentView payment={{ ...requested, dueOn: '2026-12-31', dueChangedFrom: '2026-12-18' }} caseInfo={caseInfo} />)
    expect(screen.getByText('設計師已把付款期限從 12/18（五）改成 12/31（四）。')).toBeInTheDocument()
    expect(screen.getByText('請於 12/31（四）前付款')).toBeInTheDocument()
  })
})
