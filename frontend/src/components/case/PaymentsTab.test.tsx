import { fireEvent, render as renderPlain, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Case, Expense, PaymentMilestone } from '../../api/types.ts'
import { forgetIssuesInvoices, rememberIssuesInvoices } from '../../lib/receiptNo.ts'
import { skipGate } from '../../lib/studioProfile.ts'
import { MemoryRouter } from 'react-router'
import PaymentsTab from './PaymentsTab.tsx'
import { findRowMenu, openRowMenu, pickFromRowMenu } from '../../test/rowMenu.ts'

function render(tab: ReactElement) {
  return renderPlain(tab, { wrapper: MemoryRouter })
}

async function openStage(name: RegExp) {
  fireEvent.click(await screen.findByRole('button', { name, expanded: false }))
}

const caseData = { id: 4, name: '王宅', clientName: '王小姐', summary: { contractTotal: 100000, paidTotal: 0 } } as Case

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('PaymentsTab milestone editor', () => {
  beforeEach(() => skipGate('payment'))
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
    forgetIssuesInvoices()
  })

  it('locks agreement installments and adds an extra revision in one tap', async () => {
    const fee = (id: number, name: string, amount: number, extra: Partial<PaymentMilestone> = {}) =>
      ({ id, caseId: 4, position: id, name, amount, requestedAt: null, paidAt: null, paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [], kind: 'design', ...extra }) as PaymentMilestone
    const designFees = [fee(1, '丈量費', 3000), fee(2, '設計簽約', 30000, { designAgreementId: 9 })]
    let number = 1
    const posts: unknown[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const name = `超過次數的修改費（第 ${number} 次）`
      if (init?.method === 'POST') {
        posts.push([String(input), JSON.parse(String(init.body))])
        designFees.push(fee(10 + number, name, 3150))
        number += 1
        return Promise.resolve(jsonResponse(designFees.at(-1), 201))
      }
      const extraRevision = { number, name, amount: 3150, tax: 150, includedRevisions: 2 }
      return Promise.resolve(jsonResponse(String(input).endsWith('/payments') ? { milestones: [], suggested: [], designFees, advances: [], unbilledAdvances: [], extraRevision } : []))
    }))
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    expect(await screen.findByText(/委託單的各期不能在這裡刪除或改金額/)).toBeInTheDocument()
    expect(within(openRowMenu({ about: '丈量費' })).getByRole('menuitem', { name: '刪除' })).toBeInTheDocument()
    await openStage(/^設計簽約/)
    expect(screen.queryByRole('button', { name: '更多：設計簽約' })).toBeNull()
    expect(screen.getByText('委託單包含 2 次修改，超過的每次加收 NT$ 3,150（含 5% 營業稅 NT$ 150）。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '＋ 加收一次修改 NT$ 3,150' }))
    expect(await screen.findByText(/已加「超過次數的修改費（第 1 次）」/)).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /^超過次數的修改費（第 1 次）/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '＋ 加收一次修改 NT$ 3,150' }))
    expect(await screen.findByText(/已加「超過次數的修改費（第 2 次）」/)).toBeInTheDocument()
    expect(posts).toEqual([1, 2].map((n) => ['/api/cases/4/design-fees/extra-revision', { number: n }]))
  })

  it('removes a milestone and puts the balance on the last one', async () => {
    let saved: unknown = null
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          saved = JSON.parse(String(init.body))
          return Promise.resolve(jsonResponse({ milestones: [], suggested: [], designFees: [], advances: [], unbilledAdvances: [] }))
        }
        return Promise.resolve(
          jsonResponse({
            milestones: [],
            suggested: [
              { name: '簽約', amount: 30000 },
              { name: '中期', amount: 40000 },
              { name: '完工', amount: 30000 },
            ],
            designFees: [],
            advances: [],
            unbilledAdvances: [],
          }),
        )
      }),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: '刪除第 2 期' }))
    expect(screen.getByText(/合計 NT\$ 60,000/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '差額補到最後一期' }))
    expect((screen.getByLabelText('第 2 期金額') as HTMLInputElement).value).toBe('70000')
    expect(screen.queryByRole('button', { name: '差額補到最後一期' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '儲存節點' }))
    await vi.waitFor(() =>
      expect(saved).toEqual({
        milestones: [
          { name: '簽約', amount: 30000 },
          { name: '完工', amount: 70000 },
        ],
      }),
    )
  })

  describe('replanning', () => {
    const three = [{ name: '簽約', amount: 30000, percentMilli: 30000 }, { name: '中期', amount: 40000, percentMilli: 40000 }, { name: '完工', amount: 30000, percentMilli: 30000 }]
    const puts: unknown[] = []

    beforeEach(() => {
      puts.length = 0
      vi.stubGlobal('scrollBy', vi.fn())
      vi.stubGlobal('fetch', vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          puts.push(JSON.parse(String(init.body)))
        }
        return Promise.resolve(jsonResponse({ milestones: [], suggested: three, designFees: [], advances: [], unbilledAdvances: [] }))
      }))
    })

    const names = () => screen.getAllByLabelText(/^第 \d 期名稱$/).map((input) => (input as HTMLInputElement).value)

    it('says at the button which installment is unfinished and puts the cursor there every time', async () => {
      render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
      fireEvent.click(await screen.findByRole('button', { name: '新增一期' }))
      const name = screen.getByLabelText('第 4 期名稱')
      expect(name).toHaveFocus()
      for (const _ of [1, 2]) {
        name.blur()
        fireEvent.click(screen.getByRole('button', { name: '儲存節點' }))
        await vi.waitFor(() => expect(name).toHaveFocus())
        expect(name).toHaveAccessibleDescription('請填期別名稱')
        expect(screen.getByText('還沒儲存，第 4 期沒有名稱').nextElementSibling).toBe(await screen.findByRole('button', { name: '儲存節點' }))
      }
      fireEvent.change(name, { target: { value: '尾款' } })
      expect(screen.queryByText('還沒儲存，第 4 期沒有名稱')).toBeNull()
      fireEvent.change(screen.getByLabelText('第 2 期金額'), { target: { value: '四萬' } })
      fireEvent.click(screen.getByRole('button', { name: '儲存節點' }))
      await vi.waitFor(() => expect(screen.getByLabelText('第 2 期金額')).toHaveFocus())
      expect(screen.getByText('還沒儲存，第 2 期的金額不對')).toBeInTheDocument()
      expect(puts).toEqual([])
    })

    it('adds an installment in between and moves one up without losing names or percentages', async () => {
      render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
      fireEvent.click(await screen.findByRole('button', { name: '在第 1 期後面加一期' }))
      expect(names()).toEqual(['簽約', '', '中期', '完工'])
      expect(screen.getByLabelText('第 2 期名稱')).toHaveFocus()
      fireEvent.change(screen.getByLabelText('第 2 期名稱'), { target: { value: '拆除' } })
      fireEvent.change(screen.getByLabelText('第 2 期比例'), { target: { value: '10' } })
      fireEvent.change(screen.getByLabelText('第 4 期比例'), { target: { value: '20' } })
      expect(screen.queryByRole('button', { name: '第 1 期往上移' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: '第 3 期往上移' }))
      fireEvent.click(screen.getByRole('button', { name: '儲存節點' }))
      await vi.waitFor(() => expect(puts).toEqual([{ milestones: [three[0], three[1], { name: '拆除', amount: 10000, percentMilli: 10000 }, { ...three[2], amount: 20000, percentMilli: 20000 }] }]))
    })
  })

  it('applies a preset split, takes a percentage and warns when the quote terms differ', async () => {
    let saved: unknown = null
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'PUT') {
          saved = JSON.parse(String(init.body))
          return Promise.resolve(jsonResponse({ milestones: [], suggested: [], designFees: [], advances: [], unbilledAdvances: [] }))
        }
        if (url.endsWith('/quotes')) {
          return Promise.resolve(
            jsonResponse([
              { id: 1, version: 1, status: 'confirmed', terms: '付款：簽約 50%、完工 50%' },
              { id: 2, version: 2, status: 'confirmed', terms: '1. 未含 5% 營業稅\n2. 簽約 30%、木作進場 40%、完工驗收 30%' },
            ]),
          )
        }
        return Promise.resolve(
          jsonResponse({
            milestones: [],
            suggested: [
              { name: '開工前', amount: 20000 },
              { name: '完成 1/3', amount: 20000 },
              { name: '完成 2/3', amount: 20000 },
              { name: '完工', amount: 20000 },
              { name: '驗收點交', amount: 15000 },
              { name: '保固金', amount: 5000 },
            ],
            designFees: [],
            advances: [],
            unbilledAdvances: [],
          }),
        )
      }),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    expect(await screen.findByText('報價條款寫的分期是 30/40/30，和付款節點不同，業主兩邊都看得到。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '6 期 內政部範本' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '3 期 30/40/30' }))
    expect(screen.getByRole('button', { name: '3 期 30/40/30' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText(/報價條款寫的分期/)).toBeNull()
    expect(screen.getByLabelText('第 2 期名稱')).toHaveValue('木作進場')
    expect(screen.getByText('期別名稱可以在下面「期別名稱」直接改，按「儲存節點」才生效。')).toBeInTheDocument()
    expect(screen.getByLabelText('第 2 期金額')).toHaveValue('40000')
    expect(screen.getByText(/剛好等於合約/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('第 3 期比例'), { target: { value: '25' } })
    expect(screen.getByLabelText('第 3 期金額')).toHaveValue('25000')
    expect(screen.getByText(/還差 NT\$ 5,000/)).toBeInTheDocument()
    expect(screen.getByText('報價條款寫的分期是 30/40/30，和付款節點不同，業主兩邊都看得到。')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('第 3 期金額'), { target: { value: '30000' } })
    expect(screen.getByLabelText('第 3 期比例')).toHaveValue('30')

    fireEvent.click(screen.getByRole('button', { name: '儲存節點' }))
    await vi.waitFor(() =>
      expect(saved).toEqual({
        milestones: [
          { name: '簽約', amount: 30000, percentMilli: 30000 },
          { name: '木作進場', amount: 40000, percentMilli: 40000 },
          { name: '完工驗收', amount: 30000 },
        ],
      }),
    )
  })

  it('names template milestones after the quote trades without renaming saved ones', async () => {
    let saved: unknown = null
    const existing = (id: number, name: string, amount: number) => ({ id, caseId: 4, position: id, name, amount, requestedAt: null, paidAt: null, paidRecordedAt: null, paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [] })
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'PUT') {
          saved = JSON.parse(String(init.body))
          return Promise.resolve(jsonResponse({ milestones: [], suggested: [], designFees: [], advances: [], unbilledAdvances: [] }))
        }
        if (url.endsWith('/quotes')) {
          return Promise.resolve(
            jsonResponse([
              {
                id: 2,
                version: 1,
                status: 'sent',
                terms: '',
                items: [
                  { trade: '拆除', name: '拆除地磚', amount: 30000 },
                  { trade: '水電工程', name: '全室配線', amount: 70000 },
                ],
              },
            ]),
          )
        }
        if (!url.endsWith('/payments')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(
          jsonResponse({
            milestones: [existing(1, '簽約', 30000), existing(2, '木作進場', 40000), existing(3, '完工驗收', 30000)],
            suggested: [],
            designFees: [],
            advances: [],
            unbilledAdvances: [],
            splitBase: { total: 100000, basis: 'quote' },
          }),
        )
      }),
    )
    renderPlain(
      <MemoryRouter>
        <PaymentsTab caseData={caseData} onChanged={() => undefined} />
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByText('調整付款節點'))
    expect(screen.getByLabelText('第 2 期名稱')).toHaveValue('木作進場')
    expect(screen.queryByText(/期別名稱可以在下面/)).toBeNull()
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/cases/4/quotes', expect.anything()))
    fireEvent.click(screen.getByRole('button', { name: '3 期 30/40/30' }))
    await waitFor(() => expect(screen.getByLabelText('第 2 期名稱')).toHaveValue('水電進場'))
    expect(screen.getByRole('button', { name: '3 期 30/40/30' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('報價沒有範本寫的工種，已把「木作進場」改叫「水電進場」；期別名稱可以在下面「期別名稱」直接改，按「儲存節點」才生效。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '儲存節點' }))
    await vi.waitFor(() =>
      expect(saved).toEqual({
        milestones: [
          { name: '簽約', amount: 30000, percentMilli: 30000 },
          { name: '水電進場', amount: 40000, percentMilli: 40000 },
          { name: '完工驗收', amount: 30000, percentMilli: 30000 },
        ],
      }),
    )
    expect(await screen.findByText('✓ 已儲存付款分期')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '新增一期' }))
    expect(screen.queryByText('✓ 已儲存付款分期')).toBeNull()
  })

  it('leads to the quote when there is no price to split yet', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ milestones: [], suggested: [], designFees: [], advances: [], unbilledAdvances: [] }))))
    render(<PaymentsTab caseData={{ ...caseData, summary: { ...caseData.summary, contractTotal: 0 } }} onChanged={() => undefined} />)
    expect(await screen.findByRole('link', { name: '先開報價，再分工程款' })).toHaveAttribute('href', '/cases/4?tab=quotes')
  })

  it('adds a design fee and requests it on its own', async () => {
    const fee: PaymentMilestone = { id: 5, caseId: 7, position: 0, name: '丈量費', amount: 3000, requestedAt: null, paidAt: null, paidRecordedAt: null, paidAmount: 0, receiptNo: '', kind: 'design', status: 'pending', shareToken: '', adjustments: [] }
    let fees: PaymentMilestone[] = []
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        calls.push(`${method} ${url}`)
        if (method === 'POST' && url.endsWith('/design-fees')) {
          expect(JSON.parse(String(init?.body))).toEqual({ name: '丈量費', amount: 3000 })
          fees = [fee]
          return Promise.resolve(jsonResponse(fee, 201))
        }
        if (method === 'POST' && url.endsWith('/request')) {
          fees = [{ ...fee, status: 'requested', requestedAt: '2026-12-01T00:00:00Z', shareToken: 'tok' }]
          return Promise.resolve(jsonResponse(fees[0]))
        }
        if (url.endsWith('/link-states')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse({ milestones: [], suggested: [], designFees: fees, advances: [], unbilledAdvances: [] }))
      }),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    expect(await screen.findByText('不算進工程合約')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '傳設計委託單' })).toHaveAttribute('href', '/cases/4?tab=design-agreement')
    fireEvent.click(screen.getByRole('button', { name: '自己新增' }))
    expect(screen.getByLabelText('名稱')).toHaveValue('丈量費')
    fireEvent.change(screen.getByLabelText('金額'), { target: { value: '3000' } })
    fireEvent.click(screen.getByRole('button', { name: '新增設計費' }))
    fireEvent.click(await screen.findByRole('button', { name: '請款這期：丈量費' }))
    expect(await screen.findByRole('link', { name: '傳到 LINE：丈量費 NT$ 3,000' })).toBeInTheDocument()
    expect(calls).toContain('POST /api/payments/5/request')
  })

  it('records the receipt number when marking paid and lets it be filled later', async () => {
    const fee: PaymentMilestone = { id: 5, caseId: 7, position: 0, name: '丈量費', amount: 3000, requestedAt: null, paidAt: null, paidRecordedAt: null, paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [] }
    let fees: PaymentMilestone[] = [fee]
    const bodies: Record<string, unknown> = {}
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST' && url.endsWith('/paid')) {
          bodies.paid = JSON.parse(String(init.body))
          fees = [{ ...fee, status: 'paid', paidAt: '2026-12-02T00:00:00Z', paidAmount: 3000 }]
          return Promise.resolve(jsonResponse(fees[0]))
        }
        if (init?.method === 'POST' && url.endsWith('/receipt-link')) {
          bodies.receiptLink = true
          fees = [{ ...fees[0], shareToken: 'rcpt' }]
          return Promise.resolve(jsonResponse(fees[0]))
        }
        if (init?.method === 'PUT' && url.endsWith('/receipt-no')) {
          bodies.receipt = JSON.parse(String(init.body))
          fees = [{ ...fees[0], receiptNo: 'AB-12345678' }]
          return Promise.resolve(jsonResponse(fees[0]))
        }
        if (url.endsWith('/link-states')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse({ milestones: [], suggested: [], designFees: fees, advances: [], unbilledAdvances: [] }))
      }),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: '記錄收款' }))
    fireEvent.click(screen.getByRole('button', { name: '確認收款' }))
    expect(await screen.findByText('收款收據連結，傳給業主')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '預覽收據' })).toHaveAttribute('href', `${window.location.origin}/s/rcpt`)
    expect(screen.getByText('業主還沒開啟收據')).toBeInTheDocument()
    expect(bodies.receiptLink).toBe(true)
    fireEvent.click(await screen.findByRole('button', { name: '填號碼' }))
    fireEvent.change(screen.getByLabelText('發票／收據號碼'), { target: { value: ' AB-12345678 ' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存號碼' }))
    expect(await screen.findByText('發票／收據 AB-12345678')).toBeInTheDocument()
    expect(bodies.paid).toMatchObject({ paidAmount: 3000, receiptNo: '' })
    expect(bodies.receipt).toEqual({ receiptNo: 'AB-12345678' })
  })
  it('saves a uniform invoice number in canonical form and hints at malformed ones when the studio issues invoices', async () => {
    rememberIssuesInvoices(true)
    const fee: PaymentMilestone = { id: 5, caseId: 7, position: 0, name: '丈量費', amount: 3000, requestedAt: null, paidAt: null, paidRecordedAt: null, paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [] }
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST' && url.endsWith('/paid')) {
          bodies.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({ ...fee, status: 'paid', paidAt: '2026-12-02T00:00:00Z', paidAmount: 3000, shareToken: 'rcpt' }))
        }
        if (url.endsWith('/link-states')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse({ milestones: [], suggested: [], designFees: [fee], advances: [], unbilledAdvances: [] }))
      }),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: '記錄收款' }))
    const field = screen.getByRole('textbox', { name: '發票／收據號碼（選填）' })
    fireEvent.focus(field)
    fireEvent.change(field, { target: { value: 'ab1234' } })
    expect(screen.queryByText('統一發票號碼是 2 個英文字母加 8 個數字')).toBeNull()
    fireEvent.blur(field)
    expect(screen.getByText('統一發票號碼是 2 個英文字母加 8 個數字')).toBeInTheDocument()
    fireEvent.focus(field)
    fireEvent.change(field, { target: { value: ' ab 12345678' } })
    fireEvent.blur(field)
    expect(field).toHaveValue('AB-12345678')
    expect(screen.queryByText('統一發票號碼是 2 個英文字母加 8 個數字')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '確認收款' }))
    await vi.waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({ paidAmount: 3000, receiptNo: 'AB-12345678' })
  })

  it('creates a receipt link for a milestone paid without a request and shares a thank-you message', async () => {
    const paid: PaymentMilestone = {
      id: 8, caseId: 4, position: 0, name: '第 1 期', amount: 300000, requestedAt: '2026-12-01T00:00:00Z', paidAt: '2026-12-01T00:00:00Z',
      paidRecordedAt: null, paidAmount: 300000, receiptNo: 'AB-12345678', status: 'paid', shareToken: '', adjustments: [], label: '工程款（第 1 期）',
    }
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        calls.push(`${method} ${url}`)
        if (method === 'POST' && url.endsWith('/receipt-link')) {
          return Promise.resolve(jsonResponse({ ...paid, shareToken: 'rcpt' }))
        }
        if (url.endsWith('/link-states')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse({ milestones: [paid], suggested: [], designFees: [], advances: [], unbilledAdvances: [] }))
      }),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: /^工程款（第 1 期）/, expanded: false }))
    fireEvent.click(screen.getByRole('button', { name: '傳收據給業主' }))
    const line = await screen.findByRole('link', { name: /^傳收據到 LINE：工程款（第 1 期）\sNT\$\s300,000$/ })
    const text = decodeURIComponent(line.getAttribute('href')?.split('text=')[1] ?? '')
    expect(text).toBe(
      `王小姐您好，「王宅」工程款（第 1 期） NT$ 300,000 已於 2026/12/1 收到，謝謝您！收款收據（發票／收據號碼 AB-12345678）請看連結：\n${window.location.origin}/s/rcpt`,
    )
    expect(screen.getByRole('link', { name: '預覽收據' })).toHaveAttribute('href', `${window.location.origin}/s/rcpt`)
    expect(screen.queryByRole('button', { name: '傳收據給業主' })).toBeNull()
    expect(calls).toContain('POST /api/payments/8/receipt-link')
  })

  it('reuses the existing payment link for the receipt without calling the API', async () => {
    const paid: PaymentMilestone = {
      id: 9, caseId: 4, position: 0, name: '第 1 期', amount: 300000, requestedAt: '2026-11-20T00:00:00Z', paidAt: '2026-12-01T00:00:00Z',
      paidRecordedAt: null, paidAmount: 300000, receiptNo: '', status: 'paid', shareToken: 'pay', adjustments: [],
    }
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        calls.push(`${init?.method ?? 'GET'} ${url}`)
        if (url.endsWith('/link-states')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse({ milestones: [paid], suggested: [], designFees: [], advances: [], unbilledAdvances: [] }))
      }),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: /^第 1 期/, expanded: false }))
    fireEvent.click(screen.getByRole('button', { name: '傳收據給業主' }))
    expect(await screen.findByRole('link', { name: '預覽收據' })).toHaveAttribute('href', `${window.location.origin}/s/pay`)
    expect(calls.some((call) => call.endsWith('/receipt-link'))).toBe(false)
  })

  it('reports a receipt as opened only when the client opened the link after the payment was recorded', async () => {
    const paid: PaymentMilestone = {
      id: 9, caseId: 4, position: 0, name: '第 1 期', amount: 300000, requestedAt: '2026-11-20T00:00:00Z', paidAt: '2026-12-01T00:00:00Z',
      paidRecordedAt: '2026-12-03T02:00:00Z', paidAmount: 300000, receiptNo: '', status: 'paid', shareToken: 'pay', adjustments: [],
    }
    const unopened: PaymentMilestone = { ...paid, id: 10, name: '第 2 期', shareToken: 'pay2' }
    const opens = [
      { kind: 'payment', targetId: 9, firstOpenedAt: '2026-11-20T03:00:00Z', lastOpenedAt: '2026-12-03T06:30:00Z', openCount: 3 },
      { kind: 'payment', targetId: 10, firstOpenedAt: '2026-11-20T03:00:00Z', lastOpenedAt: '2026-12-03T01:59:00Z', openCount: 2 },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/link-states')) {
          return Promise.resolve(jsonResponse(opens))
        }
        return Promise.resolve(jsonResponse({ milestones: [paid, unopened], suggested: [], designFees: [], advances: [], unbilledAdvances: [] }))
      }),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: /^第 1 期/, expanded: false }))
    fireEvent.click(await screen.findByRole('button', { name: /^第 2 期/, expanded: false }))
    expect(await screen.findByText('業主 12/3 14:30 已開啟收據')).toBeInTheDocument()
    expect(screen.getByText('業主還沒開啟收據')).toBeInTheDocument()
  })

  it('holds a pending construction milestone as retention until N months after acceptance', async () => {
    const retention: PaymentMilestone = {
      id: 6, caseId: 4, position: 1, name: '保固金', amount: 5000, requestedAt: null, paidAt: null, paidRecordedAt: null,
      paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [],
    }
    let milestone = retention
    let body: unknown = null
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'PUT' && url.endsWith('/payments/6/retention')) {
          body = JSON.parse(String(init.body))
          milestone = { ...retention, retentionMonths: 6, retentionDueOn: '' }
          return Promise.resolve(jsonResponse(milestone))
        }
        if (url.endsWith('/link-states')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse({ milestones: [milestone], suggested: [], designFees: [], advances: [], unbilledAdvances: [] }))
      }),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    await findRowMenu('保固金')
    pickFromRowMenu('設為保留款')
    fireEvent.change(screen.getByLabelText('驗收後幾個月可以請這筆保留款'), { target: { value: '6' } })
    fireEvent.click(screen.getByRole('button', { name: '設為保留款' }))
    expect(await screen.findByText('保留款，驗收後 6 個月可請款')).toBeInTheDocument()
    expect(body).toEqual({ retentionMonths: 6 })
  })

  it('ties a milestone to a trade starting and offers to request it once met', async () => {
    const base: PaymentMilestone = {
      id: 8, caseId: 4, position: 1, name: '木作完成', amount: 30000, requestedAt: null, paidAt: null, paidRecordedAt: null,
      paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [],
    }
    let milestone = base
    let triggerBody: unknown = null
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        calls.push(`${method} ${url}`)
        if (method === 'PUT' && url.endsWith('/payments/8/trigger')) {
          triggerBody = JSON.parse(String(init?.body))
          milestone = { ...base, trigger: { kind: 'trade_start', trade: '木作', metOn: '2026-12-03', ready: true } }
          return Promise.resolve(jsonResponse(milestone))
        }
        if (method === 'POST' && url.endsWith('/payments/8/request')) {
          milestone = { ...milestone, status: 'requested', requestedAt: '2026-12-04T00:00:00Z', shareToken: 'tok', trigger: { ...milestone.trigger!, ready: false } }
          return Promise.resolve(jsonResponse(milestone))
        }
        if (url.endsWith('/link-states')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse({ milestones: [milestone], suggested: [], designFees: [], advances: [], unbilledAdvances: [], triggerTrades: ['水電', '木作'] }))
      }),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    await findRowMenu('木作完成')
    pickFromRowMenu('設定請款時機')
    const select = screen.getByLabelText('什麼時候可以請這期')
    expect(Array.from((select as HTMLSelectElement).options).map((o) => o.text)).toEqual(['不設定，自己決定', '水電進場', '水電完工', '木作進場', '木作完工', '驗收完成'])
    fireEvent.change(select, { target: { value: 'trade_start:木作' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存請款時機' }))
    expect(await screen.findByText('可以請款')).toBeInTheDocument()
    expect(triggerBody).toEqual({ kind: 'trade_start', trade: '木作' })
    expect(screen.getByText('請款時機：木作進場，12/3 已達成')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^請款：木作完成 NT\$.30,000$/ }))
    await vi.waitFor(() => expect(calls).toContain('POST /api/payments/8/request'))
    await vi.waitFor(() => expect(screen.queryByText('可以請款')).toBeNull())
    expect(await screen.findByText('請款時機：木作進場')).toBeInTheDocument()
  })

  it('says that the acceptance installment follows its name and lets the designer pick another moment', async () => {
    const closing: PaymentMilestone = {
      id: 8, caseId: 4, position: 1, name: '完工驗收', amount: 30000, requestedAt: null, paidAt: null, paidRecordedAt: null,
      paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [], trigger: { kind: 'accepted', implied: true, metOn: '2026-12-20', ready: true },
    }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(
      String(input).endsWith('/payments') ? { milestones: [closing], suggested: [], designFees: [], advances: [], unbilledAdvances: [], triggerTrades: ['清潔'] } : [],
    ))))
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    expect(await screen.findByText('請款時機：驗收完成，12/20 已達成')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '修改' }))
    const select = screen.getByLabelText('什麼時候可以請這期') as HTMLSelectElement
    expect(select.selectedOptions[0].text).toBe('不另外設定（驗收完成）')
  })

  it('tells a design fee and a construction instalment with the same name apart everywhere', async () => {
    const due = (id: number, kind: 'design' | 'construction', label: string, amount: number): PaymentMilestone => ({
      id, caseId: 4, position: 1, name: '簽約', label, kind, amount, requestedAt: null, paidAt: null, paidRecordedAt: null,
      paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [],
      trigger: { kind: 'quote_confirmed', metOn: '2026-12-02', ready: true },
    })
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(
      String(input).endsWith('/payments')
        ? { milestones: [due(8, 'construction', '工程款（簽約）', 195300)], suggested: [], designFees: [due(7, 'design', '設計費（簽約）', 31500)], advances: [], unbilledAdvances: [], triggerTrades: [] }
        : [],
    ))))
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    expect(await screen.findByText('設計費（簽約）', { selector: '.group__title' })).toBeInTheDocument()
    expect(screen.getByText('工程款（簽約）', { selector: '.group__title' })).toBeInTheDocument()
    expect(screen.getAllByText('可以請款')).toHaveLength(2)
    expect(screen.getByText('設計費（簽約）、工程款（簽約）')).toHaveAttribute('role', 'status')
    expect(screen.queryByRole('button', { name: /^請款：/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /一起請款（2 期）/ }))
    const confirm = await screen.findByRole('group', { name: /一起請款$/ })
    expect(within(confirm).getAllByRole('listitem').map((item) => item.firstChild?.textContent)).toEqual(['設計費（簽約）', '工程款（簽約）'])
    expect(screen.queryAllByText('簽約')).toHaveLength(0)
  })

  it('does not offer a billing trigger on retention milestones', async () => {
    const milestone: PaymentMilestone = {
      id: 6, caseId: 4, position: 1, name: '保固金', amount: 5000, requestedAt: null, paidAt: null, paidRecordedAt: null,
      paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [], retentionMonths: 12,
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        Promise.resolve(jsonResponse(String(input).endsWith('/link-states') ? [] : { milestones: [milestone], suggested: [], designFees: [], advances: [], unbilledAdvances: [], triggerTrades: ['木作'] })),
      ),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    expect(await screen.findByText('保留款，驗收後 12 個月可請款')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^更多：/ })).toBeNull()
  })

  it('shows when an accepted case can request its retention', async () => {
    const milestone: PaymentMilestone = {
      id: 6, caseId: 4, position: 1, name: '保固金', amount: 5000, requestedAt: null, paidAt: null, paidRecordedAt: null,
      paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [], retentionMonths: 12,
    }
    const responses = [
      { ...milestone, retentionDueOn: '2027-12-01', retentionDue: false },
      { ...milestone, retentionDueOn: '2027-12-01', retentionDue: true },
    ]
    for (const current of responses) {
      vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL) =>
          Promise.resolve(jsonResponse(String(input).endsWith('/link-states') ? [] : { milestones: [current], suggested: [], designFees: [], advances: [], unbilledAdvances: [] })),
        ),
      )
      const { unmount } = render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
      expect(await screen.findByText(current.retentionDue ? '保留款可以請款了' : '保留款，2027/12/1 起可請款')).toBeInTheDocument()
      unmount()
    }
  })

  it('bills chosen advances as a separate request and lists their items', async () => {
    const fridge: Expense = { id: 11, caseId: 4, spentOn: '2026-11-20', payee: '全國電子', trade: '', amount: 32000, note: '冰箱', paid: true, paidOn: '2026-11-20', photoIds: [3], reimbursable: true, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '' }
    const lamp: Expense = { ...fridge, id: 12, payee: '燈飾店', note: '', amount: 6000 }
    let unbilled = [fridge, lamp]
    let advances: PaymentMilestone[] = []
    let billed: unknown = null
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/link-states')) {
          return Promise.resolve(jsonResponse([]))
        }
        if (init?.method === 'POST' && String(input).endsWith('/advances')) {
          billed = JSON.parse(String(init.body))
          const advance: PaymentMilestone = { id: 30, caseId: 4, position: 0, name: '代墊款', amount: 32000, requestedAt: null, paidAt: null, paidRecordedAt: null, paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [], kind: 'advance', advanceItems: [{ spentOn: '2026-11-20', payee: '全國電子', note: '冰箱', amount: 32000 }] }
          advances = [advance]
          unbilled = [lamp]
          return Promise.resolve(jsonResponse(advance, 201))
        }
        return Promise.resolve(jsonResponse({ milestones: [], suggested: [], designFees: [], advances, unbilledAdvances: unbilled }))
      }),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    expect(await screen.findByRole('button', { name: '建立代墊款請款 NT$ 38,000' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: /燈飾店/ }))
    fireEvent.click(screen.getByRole('button', { name: '建立代墊款請款 NT$ 32,000' }))
    await vi.waitFor(() => expect(billed).toEqual({ name: '代墊款', expenseIds: [11] }))
    const items = await screen.findByRole('list', { name: '代墊明細' })
    expect(items).toHaveTextContent('全國電子 冰箱')
    expect(screen.getByRole('button', { name: '建立代墊款請款 NT$ 6,000' })).toBeInTheDocument()
  })
})

describe('PaymentsTab payment requests', () => {
  beforeEach(() => skipGate('payment'))
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  const base: PaymentMilestone = {
    id: 21, caseId: 4, position: 0, name: '開工款', amount: 30000, requestedAt: null, paidAt: null, paidRecordedAt: null,
    paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [],
  }

  const met = { kind: 'accepted' as const, metOn: '2026-12-10', ready: true }
  const due: PaymentMilestone = { ...base, trigger: met }

  function stubMilestones(initial: PaymentMilestone[], respond: (method: string, url: string, milestones: PaymentMilestone[]) => PaymentMilestone[] | null, designFees: PaymentMilestone[] = []) {
    let milestones = initial
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        calls.push(`${method} ${url}`)
        if (url.endsWith('/link-states')) {
          return Promise.resolve(jsonResponse([]))
        }
        if (method !== 'GET') {
          const next = respond(method, url, milestones)
          if (next) {
            milestones = next
          }
          const id = Number(url.split('/payments/')[1]?.split('/')[0])
          return Promise.resolve(jsonResponse(milestones.find((m) => m.id === id) ?? milestones[0]))
        }
        return Promise.resolve(jsonResponse({ milestones, suggested: [], designFees, advances: [], unbilledAdvances: [], triggerTrades: [] }))
      }),
    )
    return calls
  }

  it('keeps the sticky bar on the milestone just billed so a double tap never bills the next one', async () => {
    const second: PaymentMilestone = { ...due, id: 22, position: 1, name: '中期款' }
    const third: PaymentMilestone = { ...base, id: 23, position: 2, name: '尾款' }
    const calls = stubMilestones([due, second, third], (_method, url, milestones) =>
      milestones.map((m) => (url.endsWith(`/payments/${m.id}/request`) ? { ...m, status: 'requested', requestedAt: '2026-12-11T00:00:00Z', shareToken: `tok${m.id}` } : m)),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    const first = await screen.findByRole('button', { name: '請款這期：開工款' })
    fireEvent.click(first)
    fireEvent.click(first)
    const line = await screen.findByRole('link', { name: '傳到 LINE：開工款 NT$ 30,000' })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('/s/tok21')
    expect(screen.getByText('開工款：還沒傳給業主')).toHaveAttribute('role', 'status')
    expect(screen.queryByRole('button', { name: /^請款：中期款/ })).toBeNull()
    const moveOn = screen.getByRole('button', { name: '下一期：中期款' })
    expect(moveOn).toBeDisabled()
    await vi.waitFor(() => expect(moveOn).toBeEnabled(), { timeout: 2000 })
    fireEvent.click(moveOn)
    const next = await screen.findByRole('button', { name: /^請款：中期款/ })
    fireEvent.click(next)
    expect(calls.filter((call) => call.startsWith('POST'))).toEqual(['POST /api/payments/21/request'])
    expect(next).toBeDisabled()
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /^請款：中期款/ })).toBeEnabled(), { timeout: 2000 })
    fireEvent.click(screen.getByRole('button', { name: /^請款：中期款/ }))
    await vi.waitFor(() => expect(calls.filter((call) => call.startsWith('POST'))).toEqual(['POST /api/payments/21/request', 'POST /api/payments/22/request']))
    expect(await screen.findByRole('link', { name: '傳到 LINE：中期款 NT$ 30,000' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^下一期/ })).toBeNull()
  })

  const billed = (milestones: PaymentMilestone[], url: string): PaymentMilestone[] =>
    milestones.map((m) => (url.endsWith(`/payments/${m.id}/request`) ? { ...m, status: 'requested', requestedAt: '2026-12-11T00:00:00Z', shareToken: `tok${m.id}` } : m))
  const posts = (calls: string[]) => calls.filter((call) => call.startsWith('POST'))

  it('asks before requesting an installment whose billing condition is not met', async () => {
    const requested: PaymentMilestone = { ...base, status: 'requested', requestedAt: '2026-12-11T00:00:00Z', shareToken: 'tok21' }
    const early: PaymentMilestone = { ...base, id: 22, position: 1, name: '油漆完工款', trigger: { kind: 'trade_done', trade: '油漆', ready: false, expectedOn: '2099-01-28' } }
    const calls = stubMilestones([requested, early], (_method, url, milestones) => billed(milestones, url))
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: /^油漆完工款/, expanded: false }))
    const ask = await screen.findByRole('button', { name: '請款這期：油漆完工款' })
    expect(screen.queryByRole('button', { name: /^請款：/ })).toBeNull()
    fireEvent.click(ask)
    const notice = await screen.findByRole('alert')
    expect(notice).toHaveTextContent('油漆完工款 還沒到請款時機：油漆完工，排程到 1/28（三）。前面的「開工款」還有 NT$ 30,000 沒收到。')
    expect(screen.getByRole('button', { name: /^仍要請款/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '先不請款' }))
    expect(screen.queryByRole('alert')).toBeNull()
    await vi.waitFor(() => expect(ask).toBeEnabled(), { timeout: 2000 })
    expect(posts(calls)).toEqual([])
    fireEvent.click(ask)
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /^仍要請款/ })).toBeEnabled(), { timeout: 2000 })
    fireEvent.click(screen.getByRole('button', { name: /^仍要請款/ }))
    await vi.waitFor(() => expect(posts(calls)).toEqual(['POST /api/payments/22/request']))
  })

  it('asks before requesting an installment that has no billing condition, naming the earlier unpaid one', async () => {
    const earlier: PaymentMilestone = { ...base, status: 'requested', requestedAt: '2026-12-11T00:00:00Z', shareToken: 'tok21' }
    const calls = stubMilestones([earlier, { ...base, id: 22, position: 1, name: '油漆完工', amount: 475833 }], () => null)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: /^油漆完工/, expanded: false }))
    fireEvent.click(await screen.findByRole('button', { name: '請款這期：油漆完工' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('油漆完工 沒有設定請款時機，請先確認「油漆完工」到了再請款。前面的「開工款」還有 NT$ 30,000 沒收到。')
    expect(posts(calls)).toEqual([])
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /^仍要請款 NT\$.475,833$/ })).toBeEnabled(), { timeout: 2000 })
    fireEvent.click(screen.getByRole('button', { name: /^仍要請款 NT\$.475,833$/ }))
    await vi.waitFor(() => expect(posts(calls)).toEqual(['POST /api/payments/22/request']))
  })

  it('makes the due design fee the bottom button, not the next construction installment', async () => {
    const fee: PaymentMilestone = { ...base, id: 31, name: '簽約', label: '設計費（簽約）', kind: 'design', designAgreementId: 5, amount: 50000, trigger: { kind: 'agreement_signed', metOn: '2026-12-04', ready: true } }
    const painting: PaymentMilestone = { ...base, id: 22, name: '油漆完工', label: '工程款（油漆完工）', kind: 'construction', amount: 475833 }
    const calls = stubMilestones([painting], () => null, [fee])
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    const primary = await screen.findByRole('button', { name: /^請款：設計費（簽約） NT\$.50,000$/ })
    expect(screen.queryByRole('button', { name: /^請款：工程款/ })).toBeNull()
    expect(screen.getAllByRole('listitem').filter((row) => within(row).queryByText('可以請款')).map((row) => within(row).getByText(/（.+）$/).textContent)).toEqual(['設計費（簽約）'])
    fireEvent.click(primary)
    await vi.waitFor(() => expect(posts(calls)).toEqual(['POST /api/payments/31/request']))
  })

  it('offers no bottom request while nothing is due', async () => {
    const waiting: PaymentMilestone = { ...base, id: 22, name: '油漆完工款', trigger: { kind: 'trade_done', trade: '油漆', ready: false } }
    const laterFee: PaymentMilestone = { ...base, id: 32, name: '施工圖交付', kind: 'design', designAgreementId: 5 }
    const calls = stubMilestones([waiting], () => null, [laterFee])
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    expect(await screen.findByRole('button', { name: /^油漆完工款油漆完工後可請/, expanded: false })).toBeInTheDocument()
    expect(document.querySelector('.action-bar')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '請款這期：施工圖交付' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('施工圖交付 沒有設定請款時機，請先確認「施工圖交付」到了再請款。')
    expect(posts(calls)).toEqual([])
  })

  it('requests a design fee added by hand without asking', async () => {
    const calls = stubMilestones([], () => null, [{ ...base, id: 33, name: '丈量費', kind: 'design', amount: 5000 }])
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: '請款這期：丈量費' }))
    await vi.waitFor(() => expect(posts(calls)).toEqual(['POST /api/payments/33/request']))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps the reason a payment was not recorded inside its form', async () => {
    stubMilestones([{ ...base, id: 1, name: '簽約', status: 'requested', requestedAt: '2026-12-01T00:00:00Z' }], () => null)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: /^記錄收款/ }))
    const form = screen.getByRole('group', { name: '簽約收款' })
    fireEvent.change(within(form).getByLabelText(/^金額/), { target: { value: '0' } })
    fireEvent.click(within(form).getByRole('button', { name: '確認收款' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('收款金額要大於 0')
  })

  it('opens the installments and scrolls to them when sent from the quote', async () => {
    const seen: string[] = []
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function scroll(this: Element) {
      seen.push(this.id)
    }
    try {
      stubMilestones([{ ...base, id: 1, name: '簽約' }], () => null)
      renderPlain(
        <MemoryRouter initialEntries={['/cases/4?tab=payments#milestone-split']}>
          <PaymentsTab caseData={caseData} onChanged={() => undefined} />
        </MemoryRouter>,
      )
      const split = await screen.findByText('調整付款節點')
      await vi.waitFor(() => expect(split.closest('details')).toHaveAttribute('open'))
      await vi.waitFor(() => expect(seen).toEqual(['milestone-split']))
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it('scrolls to what is due when opened from a reminder', async () => {
    const seen: string[] = []
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function scroll(this: Element) {
      seen.push(this.id)
    }
    try {
      stubMilestones([due], () => null)
      renderPlain(
        <MemoryRouter initialEntries={['/cases/4?tab=payments#billing-due']}>
          <PaymentsTab caseData={caseData} onChanged={() => undefined} />
        </MemoryRouter>,
      )
      expect(await screen.findByText('可以請款')).toBeInTheDocument()
      await vi.waitFor(() => expect(seen).toEqual(['payment-21']))
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it('asks before requesting a retention that is not due yet, and still allows it', async () => {
    const retention: PaymentMilestone = { ...base, id: 22, name: '保固金', retentionMonths: 12, retentionDueOn: '2099-12-01', retentionDue: false }
    const calls = stubMilestones([retention], (_method, url, milestones) => billed(milestones, url))
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: '請款這期：保固金' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('保固金 保留款還沒到期：驗收後 12 個月，2099/12/1 起才可以請款。')
    expect(posts(calls)).toEqual([])
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /^仍要請款/ })).toBeEnabled(), { timeout: 2000 })
    fireEvent.click(screen.getByRole('button', { name: /^仍要請款/ }))
    await vi.waitFor(() => expect(calls).toContain('POST /api/payments/22/request'))
  })

  it('folds what is settled and what comes later into one line each and leaves the due one open', async () => {
    const settled: PaymentMilestone = { ...base, id: 20, name: '簽約款', status: 'paid', requestedAt: '2026-12-01T00:00:00Z', paidAt: '2026-12-02T00:00:00Z', paidAmount: 30000, shareToken: 'tok', payments: [{ id: 5, paidOn: '2026-12-02', amount: 30000, receiptNo: '', method: 'cash' }] }
    const later: PaymentMilestone = { ...base, id: 22, name: '油漆完工款', trigger: { kind: 'trade_done', trade: '油漆', ready: false } }
    stubMilestones([settled, due, later], () => null)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    const paidHead = await screen.findByRole('button', { name: /^簽約款12\/2 已收款NT\$.30,000$/, expanded: false })
    const laterHead = screen.getByRole('button', { name: /^油漆完工款油漆完工後可請NT\$.30,000$/, expanded: false })
    expect(screen.getByRole('button', { name: /^開工款可以請款/, expanded: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^請款：開工款/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^請款這期/ })).toBeNull()
    fireEvent.click(paidHead)
    expect(screen.getByRole('list', { name: '收款紀錄' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^簽約款/, expanded: true }))
    expect(screen.queryByRole('list', { name: '收款紀錄' })).toBeNull()
    fireEvent.click(laterHead)
    expect(screen.getByRole('button', { name: '請款這期：油漆完工款' })).toBeInTheDocument()
  })

  it('opens the next installment by itself while nothing is due, and the one a link points at', async () => {
    const paid: PaymentMilestone = { ...base, id: 20, name: '簽約款', status: 'paid', requestedAt: '2026-12-01T00:00:00Z', paidAt: '2026-12-02T00:00:00Z', paidAmount: 30000 }
    stubMilestones([paid, base, { ...base, id: 22, name: '尾款' }], () => null)
    renderPlain(
      <MemoryRouter initialEntries={['/cases/4?tab=payments#payment-20']}>
        <PaymentsTab caseData={caseData} onChanged={() => undefined} />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('button', { name: /^簽約款/, expanded: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^開工款/, expanded: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^尾款還沒設定請款時機/, expanded: false })).toBeInTheDocument()
  })

  it('requests a due retention without asking and counts it with the other due installments', async () => {
    const retention: PaymentMilestone = { ...base, id: 22, name: '保固金', retentionMonths: 12, retentionDueOn: '2026-12-01', retentionDue: true }
    const calls = stubMilestones([retention], () => null)
    const { unmount } = render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    expect(await screen.findByText('保留款到期 12/1')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^請款：保固金/ }))
    await vi.waitFor(() => expect(calls).toContain('POST /api/payments/22/request'))
    expect(screen.queryByRole('alert')).toBeNull()
    unmount()

    stubMilestones([due, retention], () => null)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    expect(await screen.findByRole('button', { name: '王宅一起請款（2 期）NT$ 60,000' })).toBeInTheDocument()
  })

  it('requests with the due date picked beforehand and changes it until paid', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T02:00:00Z') })
    try {
      const bodies: string[] = []
      stubMilestones([due], (method, url, milestones) =>
        milestones.map((m) =>
          method === 'PUT' ? { ...m, dueOn: '2027-01-21', dueChangedFrom: '2027-01-05' } : url.endsWith('/request') ? { ...m, status: 'requested', requestedAt: '2026-12-22T02:00:00Z', shareToken: 'tok21', dueOn: '2027-01-05' } : m,
        ),
      )
      const stubbed = fetch
      vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST' || init?.method === 'PUT') {
          bodies.push(`${init.method} ${String(input)} ${String(init.body)}`)
        }
        return stubbed(input, init)
      }))
      render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

      expect(await screen.findByText('付款期限 12/29（二），請款後 7 天')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '改期限：開工款' }))
      const editor = screen.getByRole('group', { name: '開工款付款期限' })
      fireEvent.click(within(editor).getByRole('button', { name: '14 天後' }))
      expect(within(editor).getByLabelText('付款期限')).toHaveValue('2027-01-05')
      fireEvent.click(within(editor).getByRole('button', { name: '改成這天' }))
      await vi.waitFor(() => expect(screen.getAllByText('付款期限 1/5（二）')).toHaveLength(2))
      fireEvent.click(screen.getByRole('button', { name: /^請款：開工款/ }))
      await vi.waitFor(() => expect(bodies).toEqual(['POST /api/payments/21/request {"dueOn":"2027-01-05"}']))

      expect(await screen.findByRole('link', { name: '傳到 LINE：開工款 NT$ 30,000' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '改期限：開工款' }))
      fireEvent.click(screen.getByRole('button', { name: '30 天後' }))
      fireEvent.click(screen.getByRole('button', { name: '改成這天' }))
      expect(await screen.findByText(/^原訂 1\/5（二）。業主的連結會寫出新舊期限/)).toBeInTheDocument()
      expect(bodies[1]).toBe('PUT /api/payments/21/due-on {"dueOn":"2027-01-21"}')
    } finally {
      vi.useRealTimers()
    }
  })

  it('requests every ready installment together and keeps the combined message after reloading', async () => {
    const ready = { kind: 'accepted' as const, metOn: '2026-12-10', ready: true }
    const second: PaymentMilestone = { ...base, id: 22, position: 1, name: '中期款', amount: 40000, trigger: ready }
    const third: PaymentMilestone = { ...base, id: 23, position: 2, name: '尾款', amount: 30000 }
    const calls = stubMilestones([{ ...base, trigger: ready }, second, third], (_method, url, milestones) =>
      milestones.map((m) =>
        url.endsWith(`/payments/${m.id}/request`) ? { ...m, status: 'requested', requestedAt: '2026-12-11T00:00:00Z', shareToken: `tok${m.id}`, trigger: { ...ready, ready: false } } : m,
      ),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: /^王宅一起請款（2 期）NT\$ [\d,]+$/ }))
    fireEvent.click(screen.getByRole('button', { name: '確定請款 2 期' }))
    expect(await screen.findByText('已請款 2 期，共 NT$ 70,000，傳一則給業主')).toBeInTheDocument()
    expect(calls.filter((call) => call.startsWith('POST'))).toEqual(['POST /api/payments/21/request', 'POST /api/payments/22/request'])
    await vi.waitFor(() => expect(screen.queryByText('可以請款')).toBeNull())
    const text = new URL(screen.getByRole('link', { name: '傳到 LINE：2 期請款' }).getAttribute('href') ?? '').searchParams.get('text') ?? ''
    expect(text).toContain('王小姐您好，「王宅」以下 2 期一起請款，共 NT$ 70,000：')
    expect(text).toContain('/s/tok21')
    expect(text).toContain('/s/tok22')
    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    expect(screen.queryByRole('link', { name: '傳到 LINE：2 期請款' })).toBeNull()
  })

  it('writes one reminder for every requested unpaid installment and records each reminder once', async () => {
    const requestedAt = '2026-12-01T00:00:00Z'
    const first: PaymentMilestone = { ...base, status: 'requested', requestedAt, shareToken: 'tok21' }
    const second: PaymentMilestone = { ...base, id: 22, position: 1, name: '中期款', amount: 40000, status: 'overdue', requestedAt, shareToken: 'tok22', dueOn: '2026-12-08' }
    const paid: PaymentMilestone = { ...base, id: 23, position: 2, name: '尾款', status: 'paid', requestedAt, shareToken: 'tok23' }
    const calls = stubMilestones([first, second, paid], () => null)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: /^王宅一起提醒（2 期）NT\$ [\d,]+$/ }))
    expect(screen.getByText('一起提醒 2 期，共 NT$ 70,000，傳一則給業主')).toBeInTheDocument()
    const line = screen.getByRole('link', { name: '傳到 LINE：2 期提醒' })
    const text = new URL(line.getAttribute('href') ?? '').searchParams.get('text') ?? ''
    expect(text).toContain('王小姐您好，「王宅」以下 2 期款項還沒收到，共 NT$ 70,000')
    expect(text).toContain('/s/tok21')
    expect(text).toContain('/s/tok22')
    expect(text).not.toContain('/s/tok23')
    line.addEventListener('click', (event) => event.preventDefault())
    fireEvent.click(line)
    fireEvent.click(line)
    await vi.waitFor(() => expect(calls.filter((call) => call.startsWith('POST'))).toEqual(['POST /api/payments/21/reminded', 'POST /api/payments/22/reminded']))
  })

  it('does not offer a combined reminder for a single requested installment', async () => {
    stubMilestones([{ ...base, status: 'requested', requestedAt: '2026-12-01T00:00:00Z', shareToken: 'tok' }], () => null)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    expect(await screen.findByRole('group', { name: '請款連結' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /一起提醒/ })).toBeNull()
  })

  it('explains why 一起請款 is missing while two installments wait for a trade to finish', async () => {
    const waiting = { kind: 'trade_done' as const, trade: '木作', ready: false }
    stubMilestones([{ ...base, trigger: waiting }, { ...base, id: 22, position: 1, name: '中期款', trigger: waiting }], () => null)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    expect(await screen.findByText('一起請款：要等 2 期都到請款時機（木作完工）才會出現')).toBeInTheDocument()
  })

  it('puts the design fee that became billable when the agreement was signed next to the ready installment', async () => {
    const fee: PaymentMilestone = { ...base, id: 31, name: '設計簽約', kind: 'design', designAgreementId: 5, amount: 30000, trigger: { kind: 'agreement_signed', metOn: '2026-12-04', ready: true } }
    stubMilestones([{ ...base, trigger: { kind: 'quote_confirmed', metOn: '2026-12-10', ready: true } }], () => null, [fee, { ...fee, id: 32, name: '施工圖交付', trigger: undefined }])
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    expect(await screen.findByText('業主簽設計委託單 12/4')).toBeInTheDocument()
    expect(screen.getAllByText('可以請款')).toHaveLength(2)
    expect(screen.getByRole('button', { name: /^王宅一起請款（2 期）/ })).toBeInTheDocument()
  })

  it('does not offer a combined request for a single ready installment', async () => {
    stubMilestones([{ ...base, trigger: { kind: 'accepted', metOn: '2026-12-10', ready: true } }], () => null)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    expect(await screen.findByText('可以請款')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /一起請款/ })).toBeNull()
  })

  it('offers only 確認收款 on a milestone with a transfer report and keeps other amounts behind a quiet option', async () => {
    const report = { id: 7, amount: 20000, transferredOn: '2026-12-09', accountLast5: '', note: '', reportedBy: '王小姐', reportedAt: '2026-12-10T02:00:00Z' }
    const requested: PaymentMilestone = { ...base, status: 'requested', requestedAt: '2026-12-01T00:00:00Z', shareToken: 'tok', transferReports: [report] }
    stubMilestones([requested], () => null)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    expect(await screen.findByRole('button', { name: '確認收款' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '記錄收款' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '其他金額或方式' }))
    expect((screen.getByLabelText('金額') as HTMLInputElement).value).toBe('30000')
    expect(screen.queryByText(/先看存摺或網銀/)).toBeNull()
  })

  it('withdraws a request that has no payment yet after confirming', async () => {
    const requested: PaymentMilestone = { ...base, status: 'requested', requestedAt: '2026-12-11T00:00:00Z', shareToken: 'tok' }
    const calls = stubMilestones([requested], (_method, url, milestones) =>
      url.endsWith('/withdraw') ? milestones.map((m) => ({ ...m, status: 'pending', requestedAt: null, shareToken: '', withdrawnAt: '2026-12-11T03:00:00Z' })) : null,
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    await findRowMenu('開工款')
    pickFromRowMenu('撤回請款')
    expect(screen.getByText('撤回後業主的請款連結會失效，打開時顯示「此請款已撤回」。')).toBeInTheDocument()
    expect(calls.some((call) => call.startsWith('POST'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '確定撤回' }))
    expect(await screen.findByText(/^(2026\/)?12\/11 撤回請款$/)).toBeInTheDocument()
    expect(calls).toContain('POST /api/payments/21/withdraw')
    expect(screen.queryByRole('group', { name: '請款連結' })).toBeNull()
    expect(within(openRowMenu({ about: '開工款' })).queryByRole('menuitem', { name: '撤回請款' })).toBeNull()
  })

  it('shows when an overdue milestone was last reminded', async () => {
    const overdue: PaymentMilestone = {
      ...base, status: 'overdue', requestedAt: '2026-12-01T00:00:00Z', dueOn: '2026-12-08', shareToken: 'tok', lastRemindedAt: '2026-12-10T01:05:00Z', remindCount: 2,
    }
    stubMilestones([overdue], () => null)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    expect(await screen.findByText('上次提醒 12/10 09:05，共 2 次')).toBeInTheDocument()
  })

  it('records a reminder when the overdue payment link is sent to LINE', async () => {
    const overdue: PaymentMilestone = { ...base, status: 'overdue', requestedAt: '2026-12-01T00:00:00Z', dueOn: '2026-12-08', shareToken: 'tok' }
    const calls = stubMilestones([overdue], (_method, url, milestones) =>
      url.endsWith('/reminded') ? milestones.map((m) => ({ ...m, lastRemindedAt: '2026-12-10T01:05:00Z', remindCount: 1 })) : null,
    )
    const onChanged = vi.fn()
    render(<PaymentsTab caseData={caseData} onChanged={onChanged} />)

    fireEvent.click(await screen.findByRole('link', { name: /^提醒：開工款\sNT\$\s30,000$/ }))
    expect(await screen.findByText('上次提醒 12/10 09:05')).toBeInTheDocument()
    expect(calls).toContain('POST /api/payments/21/reminded')
    expect(onChanged).toHaveBeenCalled()
  })

  it('does not count the first payment request notice as a reminder', async () => {
    const requested: PaymentMilestone = { ...base, status: 'requested', requestedAt: '2026-12-11T00:00:00Z', dueOn: '2026-12-18', shareToken: 'tok' }
    const calls = stubMilestones([requested], () => null)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    expect(await screen.findByRole('group', { name: '請款連結' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: /^傳到 LINE：開工款\sNT\$\s30,000$/ }))
    expect(calls.some((call) => call.endsWith('/reminded'))).toBe(false)
  })

  it('does not offer withdrawal once a payment is recorded', async () => {
    const paid: PaymentMilestone = { ...base, status: 'paid', requestedAt: '2026-12-01T00:00:00Z', paidAt: '2026-12-02T00:00:00Z', paidAmount: 30000, shareToken: 'tok' }
    stubMilestones([paid], () => null)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    expect(await screen.findByText('開工款')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^更多：/ })).toBeNull()
  })

  it('keeps a short payment open and can waive the shortfall', async () => {
    const partial: PaymentMilestone = {
      ...base, amount: 34920, status: 'partial', requestedAt: '2026-12-01T00:00:00Z', paidAmount: 30000, shareToken: 'tok',
      payments: [{ id: 1, paidOn: '2026-12-03', amount: 30000, receiptNo: '' }],
    }
    const calls = stubMilestones([partial], (_method, url, milestones) =>
      url.endsWith('/waive-shortfall') ? milestones.map((m) => ({ ...m, status: 'paid', paidAt: '2026-12-06T00:00:00Z', waivedAmount: 4920 })) : null,
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    expect(await screen.findByText('已收 NT$ 30,000，尚差 NT$ 4,920')).toBeInTheDocument()
    expect(screen.getByText('部分收款')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '記錄後續收款：開工款' }))
    expect((screen.getByLabelText('金額') as HTMLInputElement).value).toBe('4920')
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(within(openRowMenu({ about: '開工款' })).queryByRole('menuitem', { name: '撤回請款' })).toBeNull()
    fireEvent.click(screen.getByRole('menuitem', { name: '差額折讓／不再收' }))
    expect(screen.getByText('差額 NT$ 4,920 不再向業主收取，這一期會結清並記為折讓。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '確定折讓' }))
    expect(await screen.findByText('差額 NT$ 4,920 已折讓不再收')).toBeInTheDocument()
    expect(calls).toContain('POST /api/payments/21/waive-shortfall')
  })

  it('confirms a client transfer report through the prefilled payment form or dismisses it', async () => {
    const report = { id: 7, amount: 30000, transferredOn: '2026-12-09', accountLast5: '12345', note: '用太太的帳戶', reportedBy: '王小姐', reportedAt: '2026-12-10T02:00:00Z' }
    const requested: PaymentMilestone = { ...base, status: 'requested', requestedAt: '2026-12-01T00:00:00Z', shareToken: 'tok', transferReports: [report] }
    const bodies: string[] = []
    const calls = stubMilestones([requested], (_method, url, milestones) => {
      if (url.endsWith('/transfer-reports/7/record')) {
        return milestones.map((m) => ({
          ...m, status: 'paid', paidAt: '2026-12-09T00:00:00Z', paidAmount: 30000, transferReports: [],
          payments: [{ id: 1, paidOn: '2026-12-09', amount: 30000, receiptNo: '', method: 'transfer', accountLast5: '12345' }],
        }))
      }
      return null
    })
    const fetchMock = vi.mocked(fetch)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    expect(await screen.findByText('王小姐 12/10 回報已匯款 NT$ 30,000（末五碼 12345）')).toBeInTheDocument()
    expect(screen.getByText(/用太太的帳戶/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^更多：/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '確認收款' }))
    expect((screen.getByLabelText('金額') as HTMLInputElement).value).toBe('30000')
    expect((screen.getByLabelText('收款日') as HTMLInputElement).value).toBe('2026-12-09')
    expect(screen.getByRole('button', { name: '匯款' })).toHaveAttribute('aria-pressed', 'true')
    expect((screen.getByLabelText('帳號末五碼（選填）') as HTMLInputElement).value).toBe('12345')
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    fireEvent.click(screen.getByRole('button', { name: '確認收款' }))
    fireEvent.click(screen.getByRole('button', { name: '確認收款' }))
    await vi.waitFor(() => expect(calls).toContain('POST /api/transfer-reports/7/record'))
    for (const [input, init] of fetchMock.mock.calls) {
      if (String(input).endsWith('/record')) {
        bodies.push(String(init?.body))
      }
    }
    expect(JSON.parse(bodies[0])).toEqual({ paidAmount: 30000, paidOn: '2026-12-09', receiptNo: '', method: 'transfer', accountLast5: '12345' })
    expect(calls).not.toContain('POST /api/payments/21/paid')
    expect(await screen.findByText(/匯款（末五碼 12345）/)).toBeInTheDocument()
  })

  it('confirms every part of one settlement transfer at once after a confirmation step', async () => {
    const report = { id: 7, amount: 150000, transferredOn: '2026-12-09', accountLast5: '54321', note: '', reportedBy: '王小姐', reportedAt: '2026-12-10T02:00:00Z', batchId: 7, batchTotal: 180000 }
    const first: PaymentMilestone = { ...base, status: 'requested', requestedAt: '2026-12-01T00:00:00Z', shareToken: 'tok', name: '中期款', transferReports: [report] }
    const second: PaymentMilestone = { ...base, id: 22, position: 1, status: 'requested', requestedAt: '2026-12-02T00:00:00Z', shareToken: 'tok2', name: '尾款', transferReports: [{ ...report, id: 8, amount: 30000 }] }
    const calls = stubMilestones([first, second], (_method, url, milestones) =>
      url.endsWith('/transfer-batches/7/record') ? milestones.map((m) => ({ ...m, status: 'partial', paidAmount: m.transferReports?.[0]?.amount ?? 0, transferReports: [] })) : null,
    )
    const recordMilestones = vi.mocked(fetch).getMockImplementation()!
    const receipts = [
      { milestoneId: 21, milestoneName: '中期款', amount: 150000, paidOn: '2026-12-09', shareToken: 'tok' },
      { milestoneId: 22, milestoneName: '尾款', amount: 30000, paidOn: '2026-12-09', shareToken: 'tok2' },
    ]
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const response = await recordMilestones(input, init)
      return String(input).endsWith('/transfer-batches/7/record') ? jsonResponse({ recorded: 2, receipts }) : response
    })
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    expect(await screen.findByText('王小姐 12/10 回報已匯款 NT$ 180,000（末五碼 54321）')).toBeInTheDocument()
    const batch = screen.getByLabelText('一筆匯款付多期')
    expect(batch).toHaveTextContent('分到 2 期')
    expect(batch).toHaveTextContent('中期款')
    expect(batch).toHaveTextContent('NT$ 30,000')
    expect(screen.queryByRole('button', { name: '確認收款' })).toBeNull()
    await openStage(/^尾款/)
    expect(screen.getByText('業主一次匯 NT$ 180,000，這期算 NT$ 30,000')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: '去確認這筆匯款' })[1])
    expect(batch).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: '全部確認收款' }))
    expect(screen.getByText(/確認 2 期共 NT\$ 180,000 都已入帳/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(calls).not.toContain('POST /api/transfer-batches/7/record')
    fireEvent.click(screen.getByRole('button', { name: '全部確認收款' }))
    fireEvent.click(screen.getByRole('button', { name: '確定全部收款' }))
    await vi.waitFor(() => expect(calls).toContain('POST /api/transfer-batches/7/record'))
    const sent = vi.mocked(fetch).mock.calls.find(([input]) => String(input).endsWith('/transfer-batches/7/record'))?.[1]?.body
    expect(JSON.parse(String(sent))).toEqual({ amount: 180000, paidOn: '2026-12-09', accountLast5: '54321', parts: [{ reportId: 7, amount: 150000 }, { reportId: 8, amount: 30000 }] })
    await vi.waitFor(() => expect(screen.queryByLabelText('一筆匯款付多期')).toBeNull())
    const confirmation = screen.getByLabelText('合併收款確認')
    expect(confirmation).toHaveTextContent('已記 2 期收款')
    const line = within(confirmation).getByRole('link', { name: /^傳到 LINE：2 期收款\sNT\$\s180,000$/ })
    const text = decodeURIComponent(line.getAttribute('href')!.split('text=')[1])
    expect(text).toContain('王小姐您好，「王宅」以下 2 期共 NT$ 180,000 已於 2026/12/9 收到：')
    expect(text).toContain(`・中期款 NT$ 150,000，收據：\n${window.location.origin}/s/tok\n`)
    expect(text).toContain(`・尾款 NT$ 30,000，收據：\n${window.location.origin}/s/tok2\n謝謝您！`)
    expect(open).not.toHaveBeenCalled()
    fireEvent.click(within(confirmation).getByRole('button', { name: '完成' }))
    expect(screen.queryByLabelText('合併收款確認')).toBeNull()
    open.mockRestore()
  })

  function stubSharedTransfer(answer: unknown) {
    const report = { id: 7, amount: 123278, transferredOn: '2026-12-09', accountLast5: '67890', note: '', reportedBy: '王小姐', reportedAt: '2026-12-10T02:00:00Z', batchId: 7, batchTotal: 175537, photoId: 3 }
    const first: PaymentMilestone = { ...base, status: 'requested', requestedAt: '2026-12-01T00:00:00Z', shareToken: 'tok', name: '簽約', transferReports: [report] }
    const second: PaymentMilestone = { ...base, id: 22, position: 1, status: 'requested', requestedAt: '2026-12-02T00:00:00Z', shareToken: 'tok2', name: '木作進場', transferReports: [{ ...report, id: 8, amount: 52259, photoId: undefined }] }
    const calls = stubMilestones([first, second], (_method, url, milestones) => (url.includes('/transfer-batches/') ? milestones.map((m) => ({ ...m, transferReports: [] })) : null))
    const answerAll = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const response = await answerAll(input, init)
      return String(input).includes('/transfer-batches/') ? jsonResponse(answer) : response
    })
    return calls
  }

  function sentTo(path: string) {
    const body = vi.mocked(fetch).mock.calls.find(([input]) => String(input).endsWith(path))?.[1]?.body
    return JSON.parse(String(body))
  }

  it('corrects the date, digits and split of one transfer before confirming it', async () => {
    const calls = stubSharedTransfer({ recorded: 2, receipts: [] })
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    const batch = await screen.findByLabelText('一筆匯款付多期')
    expect(within(batch).getByAltText('業主附的轉帳截圖')).toBeInTheDocument()
    fireEvent.click(within(batch).getByRole('button', { name: '全部確認收款' }))
    fireEvent.click(within(batch).getByRole('button', { name: '金額或日期不同' }))
    fireEvent.change(within(batch).getByLabelText('木作進場'), { target: { value: '0' } })
    fireEvent.click(within(batch).getByRole('button', { name: '確定全部收款' }))
    expect(await screen.findByText(/每一期的金額都要大於 0/)).toBeInTheDocument()
    expect(calls).not.toContain('POST /api/transfer-batches/7/record')
    fireEvent.change(within(batch).getByLabelText('木作進場'), { target: { value: '52000' } })
    fireEvent.change(within(batch).getByLabelText('收款日'), { target: { value: '2026-12-08' } })
    fireEvent.change(within(batch).getByLabelText('帳號末五碼（選填）'), { target: { value: '11111' } })
    expect(within(batch).getByText(/確認 2 期共 NT\$ 175,278 都已入帳/)).toBeInTheDocument()
    fireEvent.click(within(batch).getByRole('button', { name: '確定全部收款' }))
    await vi.waitFor(() => expect(calls).toContain('POST /api/transfer-batches/7/record'))
    expect(sentTo('/record')).toEqual({ amount: 175278, paidOn: '2026-12-08', accountLast5: '11111', parts: [{ reportId: 7, amount: 123278 }, { reportId: 8, amount: 52000 }] })
  })

  it('removes one transfer from every bill at once and offers to tell the client', async () => {
    const report = { amount: 175537, transferredOn: '2026-12-09', reportedAt: '2026-12-10T02:00:00Z', reason: '金額不符', dismissedAt: '2026-12-11T02:00:00Z' }
    const calls = stubSharedTransfer({ report, names: ['簽約', '木作進場'], shareToken: 'tok' })
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    const batch = await screen.findByLabelText('一筆匯款付多期')
    fireEvent.click(within(batch).getByRole('button', { name: '回報有誤，刪除' }))
    fireEvent.click(screen.getByRole('button', { name: '金額不符' }))
    fireEvent.click(screen.getByRole('button', { name: '刪除回報' }))
    await vi.waitFor(() => expect(calls).toContain('POST /api/transfer-batches/7/dismiss'))
    expect(sentTo('/dismiss')).toEqual({ reason: '金額不符' })
    const told = await screen.findByLabelText('回報已刪除')
    const line = within(told).getByRole('link', { name: /^傳到 LINE：回報的\sNT\$\s175,537$/ })
    expect(decodeURIComponent(line.getAttribute('href')!)).toContain('簽約、木作進場您 12/10 回報的匯款 NT$ 175,537，我這邊還沒辦法確認：金額不符')
    fireEvent.click(within(told).getByRole('button', { name: '不用通知' }))
    expect(screen.queryByLabelText('回報已刪除')).toBeNull()
  })

  it('records the payment method and only asks transfers for the account last 5 digits', async () => {
    const requested: PaymentMilestone = { ...base, status: 'requested', requestedAt: '2026-12-01T00:00:00Z', shareToken: 'tok' }
    const calls = stubMilestones([requested], (_method, url, milestones) =>
      url.endsWith('/paid') ? milestones.map((m) => ({ ...m, status: 'paid', paidAt: '2026-12-09T00:00:00Z', paidAmount: 30000 })) : null,
    )
    const fetchMock = vi.mocked(fetch)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: '記錄收款' }))
    expect(screen.getByRole('button', { name: '匯款' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByLabelText('帳號末五碼（選填）'), { target: { value: '12a3' } })
    expect((screen.getByLabelText('帳號末五碼（選填）') as HTMLInputElement).value).toBe('123')
    fireEvent.click(screen.getByRole('button', { name: '確認收款' }))
    expect(await screen.findByText('帳號末五碼要填 5 個數字，或留空')).toBeInTheDocument()
    expect(calls).not.toContain('POST /api/payments/21/paid')

    fireEvent.click(screen.getByRole('button', { name: '現金' }))
    expect(screen.queryByLabelText('帳號末五碼（選填）')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '確認收款' }))
    await vi.waitFor(() => expect(calls).toContain('POST /api/payments/21/paid'))
    const body = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/paid'))?.[1]?.body
    expect(JSON.parse(String(body))).toMatchObject({ paidAmount: 30000, method: 'cash', accountLast5: '' })
  })

  it('corrects the method, last 5 digits and receipt number of a recorded payment', async () => {
    const partial: PaymentMilestone = {
      ...base, status: 'partial', requestedAt: '2026-12-01T00:00:00Z', paidAmount: 10000, shareToken: 'tok',
      payments: [{ id: 5, paidOn: '2026-12-03', amount: 10000, receiptNo: '', method: '' }],
    }
    const calls = stubMilestones([partial], (method, url, milestones) =>
      method === 'PUT' && url.endsWith('/payment-records/5')
        ? milestones.map((m) => ({ ...m, receiptNo: 'AB-1', payments: [{ id: 5, paidOn: '2026-12-03', amount: 10000, receiptNo: 'AB-1', method: 'transfer', accountLast5: '12345' }] }))
        : null,
    )
    const fetchMock = vi.mocked(fetch)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    expect(await screen.findByText(/未記錄付款方式/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^修改 .* 這筆收款$/ }))
    expect(screen.getByText(/金額與收款日已在給業主的收據上，不能改/)).toBeInTheDocument()
    expect(screen.queryByLabelText('帳號末五碼（選填）')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '匯款' }))
    fireEvent.change(screen.getByLabelText('帳號末五碼（選填）'), { target: { value: '123' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('帳號末五碼要填 5 個數字，或留空')).toBeInTheDocument()
    expect(calls.some((call) => call.startsWith('PUT'))).toBe(false)

    fireEvent.change(screen.getByLabelText('帳號末五碼（選填）'), { target: { value: '12345' } })
    fireEvent.change(screen.getByRole('textbox', { name: '發票／收據號碼（選填）' }), { target: { value: ' AB-1 ' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(calls).toContain('PUT /api/payment-records/5'))
    const body = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/payment-records/5'))?.[1]?.body
    expect(JSON.parse(String(body))).toEqual({ method: 'transfer', accountLast5: '12345', receiptNo: 'AB-1', invoiceNotNeeded: false })
    expect(await screen.findByText(/匯款（末五碼 12345）/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '儲存' })).toBeNull()
  })

  it('copies invoice details for a recorded payment without an invoice number when the studio issues invoices', async () => {
    rememberIssuesInvoices(true)
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    const paid: PaymentMilestone = {
      ...base, status: 'partial', requestedAt: '2026-12-01T00:00:00Z', paidAmount: 21000, shareToken: 'tok',
      payments: [
        { id: 5, paidOn: '2026-12-03', amount: 21000, receiptNo: '', method: 'cash' },
        { id: 6, paidOn: '2026-12-04', amount: 1000, receiptNo: 'AB-12345678', method: 'cash' },
      ],
    }
    stubMilestones([paid], () => null)
    const invoiced = { ...caseData, invoiceInfo: { buyerType: 'personal', buyerName: '', taxId: '', carrier: '/ABC1234', source: 'designer', updatedAt: null } } as Case
    render(<PaymentsTab caseData={invoiced} onChanged={() => undefined} />)

    const copies = await screen.findAllByRole('button', { name: /^複製開票資料：/ })
    expect(copies).toHaveLength(1)
    fireEvent.click(copies[0])
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('買受人：王小姐\n載具：/ABC1234\n品名：室內裝修工程款（開工款）\n金額（含稅）：NT$ 21,000\n銷售額：20,000\n稅額：1,000'))
  })

  it('marks a recorded payment as needing no invoice and undoes it', async () => {
    const marked = { id: 5, paidOn: '2026-12-03', amount: 10000, receiptNo: '', method: 'cash' as const, invoiceNotNeeded: true }
    const partial: PaymentMilestone = {
      ...base, status: 'partial', requestedAt: '2026-12-01T00:00:00Z', paidAmount: 10000, shareToken: 'tok',
      payments: [{ id: 5, paidOn: '2026-12-03', amount: 10000, receiptNo: '', method: 'cash' }],
    }
    let putCount = 0
    const calls = stubMilestones([partial], (method, url, milestones) => {
      if (method !== 'PUT' || !url.endsWith('/payment-records/5')) return null
      putCount++
      return milestones.map((m) => ({ ...m, payments: [putCount === 1 ? marked : { ...marked, invoiceNotNeeded: false }] }))
    })
    const fetchMock = vi.mocked(fetch)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: /^修改 .* 這筆收款$/ }))
    const box = screen.getByRole('checkbox', { name: '這筆不用開發票' })
    expect(box).not.toBeChecked()
    fireEvent.click(box)
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(calls).toContain('PUT /api/payment-records/5'))
    const bodies = () => fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/payment-records/5')).map(([, init]) => JSON.parse(String(init?.body)))
    expect(bodies()[0]).toEqual({ method: 'cash', accountLast5: '', receiptNo: '', invoiceNotNeeded: true })
    await vi.waitFor(() => expect(screen.queryByRole('checkbox')).toBeNull())
    expect(await screen.findByText(/不用開發票/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^修改 .* 這筆收款$/ }))
    const again = screen.getByRole('checkbox', { name: '這筆不用開發票' })
    expect(again).toBeChecked()
    fireEvent.click(again)
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(bodies()).toHaveLength(2))
    expect(bodies()[1]).toMatchObject({ invoiceNotNeeded: false })
    await vi.waitFor(() => expect(screen.queryByText(/不用開發票/)).toBeNull())
  })

  it('deletes a wrongly recorded payment after confirming its effects', async () => {
    const paid: PaymentMilestone = {
      ...base, amount: 100000, status: 'paid', requestedAt: '2026-12-01T00:00:00Z', paidAt: '2026-12-03T00:00:00Z', paidAmount: 106000, shareToken: 'tok',
      payments: [
        { id: 5, paidOn: '2026-12-02', amount: 40000, receiptNo: '', method: 'cash' },
        { id: 6, paidOn: '2026-12-03', amount: 66000, receiptNo: '', method: 'transfer' },
      ],
    }
    const calls = stubMilestones([paid], (method, url, milestones) =>
      method === 'POST' && url.endsWith('/payment-records/6/delete')
        ? milestones.map((m) => ({
            ...m, status: 'partial', paidAt: null, paidAmount: 40000, payments: [m.payments![0]],
            deletedPayments: [{ id: 1, paidOn: '2026-12-03', amount: 66000, receiptNo: '', method: 'transfer', reason: '金額打錯', deletedAt: '2026-12-11T02:00:00Z' }],
          }))
        : null,
    )
    const fetchMock = vi.mocked(fetch)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: /^開工款/, expanded: false }))
    fireEvent.click(await screen.findByRole('button', { name: '修改 2026/12/3 這筆收款' }))
    fireEvent.click(screen.getByRole('button', { name: '刪除這筆收款' }))
    const confirm = screen.getByRole('form', { name: '刪除這筆收款' })
    expect(within(confirm).getByText(/這期變回「部分收款」/)).toBeInTheDocument()
    expect(within(confirm).getByText(/月報、帳務 CSV/)).toBeInTheDocument()
    fireEvent.click(within(confirm).getByRole('button', { name: '取消' }))
    expect(screen.queryByRole('form', { name: '刪除這筆收款' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '刪除這筆收款' }))
    fireEvent.change(screen.getByLabelText('刪除原因'), { target: { value: ' 金額打錯 ' } })
    fireEvent.click(screen.getByRole('button', { name: '確認刪除' }))
    await vi.waitFor(() => expect(calls).toContain('POST /api/payment-records/6/delete'))
    const body = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/payment-records/6/delete'))?.[1]?.body
    expect(JSON.parse(String(body))).toEqual({ reason: '金額打錯' })
    expect(await screen.findByText('已刪除的收款（1 筆）')).toBeInTheDocument()
    expect(screen.getByText(/金額打錯/)).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: '刪除這筆收款' })).toBeNull()
  })

  it('dismisses a wrong transfer report', async () => {
    const report = { id: 8, amount: 5000, transferredOn: '2026-12-09', accountLast5: '', note: '', reportedBy: '王小姐', reportedAt: '2026-12-10T02:00:00Z' }
    const requested: PaymentMilestone = { ...base, status: 'requested', requestedAt: '2026-12-01T00:00:00Z', shareToken: 'tok', transferReports: [report] }
    const calls = stubMilestones([requested], (_method, url, milestones) =>
      url.endsWith('/transfer-reports/8/dismiss')
        ? milestones.map((m) => ({ ...m, transferReports: [], dismissedReport: { amount: 5000, transferredOn: '2026-12-09', reportedAt: report.reportedAt, reason: '金額不符', dismissedAt: '2026-12-11T02:00:00Z' } }))
        : null,
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: '回報有誤，刪除' }))
    const form = screen.getByRole('form', { name: '刪除匯款回報' })
    fireEvent.click(within(form).getByRole('button', { name: '金額不符' }))
    expect(within(form).getByLabelText('刪除原因')).toHaveValue('金額不符')
    fireEvent.click(within(form).getByRole('button', { name: '刪除回報' }))
    await vi.waitFor(() => expect(calls).toContain('POST /api/transfer-reports/8/dismiss'))
    const body = vi.mocked(fetch).mock.calls.find(([input]) => String(input).endsWith('/transfer-reports/8/dismiss'))?.[1]?.body
    expect(JSON.parse(String(body))).toEqual({ reason: '金額不符' })
    await vi.waitFor(() =>
      expect(decodeURIComponent(screen.getByRole('link', { name: /^傳到 LINE：開工款回報的\sNT\$\s5,000$/ }).getAttribute('href') ?? '')).toContain('12/10 回報的匯款 NT$ 5,000，我這邊還沒辦法確認：金額不符'),
    )
  })

  it('shows the transfer screenshot the client attached', async () => {
    const report = { id: 9, amount: 5000, transferredOn: '2026-12-09', accountLast5: '', note: '', reportedBy: '王小姐', reportedAt: '2026-12-10T02:00:00Z', photoId: 42 }
    const requested: PaymentMilestone = { ...base, status: 'requested', requestedAt: '2026-12-01T00:00:00Z', shareToken: 'tok', transferReports: [report] }
    stubMilestones([requested], () => null)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    const screenshot = await screen.findByAltText('業主附的轉帳截圖')
    expect(screenshot.closest('a')).toHaveAttribute('href', '/api/photos/42')
  })

  it('notes an overpayment on a paid milestone', async () => {
    const paid: PaymentMilestone = { ...base, status: 'paid', requestedAt: '2026-12-01T00:00:00Z', paidAt: '2026-12-02T00:00:00Z', paidAmount: 30500, shareToken: 'tok' }
    stubMilestones([paid], () => null)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    expect(await screen.findByRole('button', { name: /^開工款12\/2 已收款・溢收 NT\$.500NT\$.30,000$/ })).toBeInTheDocument()
    expect(screen.queryByText(/可抵下一期/)).toBeNull()
  })

  it('says the surplus can go against the next installment while one is unpaid', async () => {
    const paid: PaymentMilestone = { ...base, status: 'paid', requestedAt: '2026-12-01T00:00:00Z', paidAt: '2026-12-02T00:00:00Z', paidAmount: 30500, shareToken: 'tok' }
    stubMilestones([paid, { ...base, id: 22, position: 1, name: '中期款' }], () => null)
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: /^開工款/, expanded: false }))
    expect(await screen.findByText('多收的 NT$ 500 可抵下一期「中期款」；請款金額不會自動扣，請先跟業主說好。')).toBeInTheDocument()
  })

  describe('while an earlier installment is partly paid', () => {
    const partial: PaymentMilestone = {
      ...base, status: 'partial', requestedAt: '2026-12-01T00:00:00Z', paidAmount: 10000, shareToken: 'tok',
      payments: [{ id: 1, paidOn: '2026-12-03', amount: 10000, receiptNo: '' }],
    }
    const second: PaymentMilestone = { ...due, id: 22, position: 1, name: '中期款', amount: 40000 }

    it('keeps the sticky bar on the installment still owed and opens its payment form', async () => {
      const calls = stubMilestones([partial, second], (_method, url, milestones) =>
        url.endsWith('/payments/21/paid') ? milestones.map((m) => (m.id === 21 ? { ...m, status: 'paid', paidAt: '2026-12-11T00:00:00Z', paidAmount: 30000 } : m)) : null,
      )
      render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

      const bar = await screen.findByRole('button', { name: '記錄後續收款：開工款' })
      expect(screen.getByText('開工款 尚差 NT$ 20,000')).toHaveAttribute('role', 'status')
      expect(screen.queryByRole('button', { name: /^請款：中期款/ })).toBeNull()
      fireEvent.click(bar)
      const form = screen.getByRole('group', { name: '開工款收款' })
      expect(form).toHaveFocus()
      expect(within(form).getByLabelText('金額')).toHaveValue('20000')
      fireEvent.click(within(form).getByRole('button', { name: '確認收款' }))
      expect(await screen.findByRole('button', { name: /^請款：中期款/ })).toBeInTheDocument()
      expect(calls).toContain('POST /api/payments/21/paid')
      expect(screen.getByRole('button', { name: '記錄收款' })).toBeInTheDocument()
    })

    it('labels payment of the next installment as early and warns before recording it', async () => {
      stubMilestones([partial, second], () => null)
      render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

      await openStage(/^中期款/)
      const early = screen.getByRole('button', { name: '這期提前收款' })
      expect(screen.queryByRole('button', { name: '記錄收款' })).toBeNull()
      fireEvent.click(early)
      expect(within(screen.getByRole('group', { name: '中期款收款' })).getByText(/「開工款」還差 NT\$ 20,000/)).toBeInTheDocument()
    })

    it('still bills the next installment after choosing it', async () => {
      const calls = stubMilestones([partial, second], (_method, url, milestones) =>
        milestones.map((m) => (url.endsWith(`/payments/${m.id}/request`) ? { ...m, status: 'requested', requestedAt: '2026-12-11T00:00:00Z', shareToken: `tok${m.id}` } : m)),
      )
      render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

      fireEvent.click(await screen.findByRole('button', { name: '下一期：中期款' }))
      const request = await screen.findByRole('button', { name: /^請款：中期款/ })
      await vi.waitFor(() => expect(request).toBeEnabled(), { timeout: 2000 })
      fireEvent.click(request)
      expect(await screen.findByRole('link', { name: '傳到 LINE：中期款 NT$ 40,000' })).toBeInTheDocument()
      expect(calls).toContain('POST /api/payments/22/request')
    })

    it('moves off the installment just billed once part of it is received', async () => {
      stubMilestones([due, { ...second, trigger: undefined }], (_method, url, milestones) =>
        url.endsWith('/payments/21/request')
          ? milestones.map((m) => (m.id === 21 ? { ...m, status: 'requested', requestedAt: '2026-12-11T00:00:00Z', shareToken: 'tok21' } : m))
          : url.endsWith('/payments/21/paid')
            ? milestones.map((m) => (m.id === 21 ? { ...m, status: 'partial', paidAmount: 10000 } : m))
            : null,
      )
      render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

      fireEvent.click(await screen.findByRole('button', { name: /^請款：開工款/ }))
      await screen.findByRole('link', { name: '傳到 LINE：開工款 NT$ 30,000' })
      fireEvent.click(screen.getAllByRole('button', { name: '記錄收款' })[0])
      fireEvent.change(screen.getByLabelText('金額'), { target: { value: '10000' } })
      fireEvent.click(screen.getByRole('button', { name: '確認收款' }))
      expect(await screen.findByRole('button', { name: '記錄後續收款：開工款' })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: '傳到 LINE：開工款 NT$ 30,000' })).toBeNull()
    })

    it('opens the pending transfer report when the client already reported the rest', async () => {
      const report = { id: 7, amount: 20000, transferredOn: '2026-12-09', accountLast5: '12345', note: '', reportedBy: '王小姐', reportedAt: '2026-12-10T02:00:00Z' }
      stubMilestones([{ ...partial, transferReports: [report] }, second], () => null)
      render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

      fireEvent.click(await screen.findByRole('button', { name: '確認匯款回報：開工款' }))
      expect(screen.getByText('先看存摺或網銀，末五碼 12345 的 NT$ 20,000 真的入帳了再確認。')).toBeInTheDocument()
      expect(screen.getByLabelText('金額')).toHaveValue('20000')
    })
  })
})

describe('PaymentsTab studio profile reminder', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  const pending: PaymentMilestone = {
    id: 31, caseId: 4, position: 0, name: '開工款', amount: 30000, requestedAt: null, paidAt: null, paidRecordedAt: null,
    paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [], trigger: { kind: 'quote_confirmed', metOn: '2026-12-02', ready: true },
  }
  const emptyStudio = { name: '', phone: '', lineId: '', taxId: '', address: '', bankName: '', bankAccount: '', accountName: '', targetMarginPercent: 30 }

  function stubWithStudio(studio: typeof emptyStudio) {
    const posts: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/studio')) {
          return Promise.resolve(jsonResponse(studio))
        }
        if (url.endsWith('/link-states')) {
          return Promise.resolve(jsonResponse([]))
        }
        if (init?.method === 'POST') {
          posts.push(url)
          return Promise.resolve(jsonResponse({ ...pending, status: 'requested' }))
        }
        return Promise.resolve(jsonResponse({ milestones: [pending], suggested: [], designFees: [], advances: [], unbilledAdvances: [], triggerTrades: [] }))
      }),
    )
    return posts
  }

  it('warns once about missing contact and bank account before the first request, then sends on skip', async () => {
    const posts = stubWithStudio(emptyStudio)
    renderPlain(
      <MemoryRouter>
        <PaymentsTab caseData={caseData} onChanged={() => undefined} />
      </MemoryRouter>,
    )
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/studio', expect.anything()))
    fireEvent.click(await screen.findByRole('button', { name: /^請款：開工款/ }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('業主連結會顯示工作室名稱與聯絡方式，你還沒填')
    expect(alert).toHaveTextContent('業主打開請款連結會看不到可以匯款的帳號')
    expect(screen.getByRole('link', { name: '填工作室資料' }).getAttribute('href')).toMatch(/^\/studio\?return=/)
    expect(posts).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: '先不填，照樣傳' }))
    await vi.waitFor(() => expect(posts).toEqual(['/api/payments/31/request']))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('asks only about the bank account when contact is filled', async () => {
    stubWithStudio({ ...emptyStudio, name: '木與光', phone: '0912345678' })
    renderPlain(
      <MemoryRouter>
        <PaymentsTab caseData={caseData} onChanged={() => undefined} />
      </MemoryRouter>,
    )
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/studio', expect.anything()))
    fireEvent.click(await screen.findByRole('button', { name: /^請款：開工款/ }))
    const alert = await screen.findByRole('alert')
    expect(alert).not.toHaveTextContent('聯絡方式')
    expect(alert).toHaveTextContent('匯款的帳號')
  })

  it('sends right away when the studio profile is complete', async () => {
    const posts = stubWithStudio({ ...emptyStudio, name: '木與光', lineId: 'wood', bankAccount: '123456' })
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/studio', expect.anything()))
    fireEvent.click(await screen.findByRole('button', { name: /^請款：開工款/ }))
    await vi.waitFor(() => expect(posts).toEqual(['/api/payments/31/request']))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('PaymentsTab before the quote is confirmed', () => {
  beforeEach(() => skipGate('payment'))
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  const planned: PaymentMilestone = {
    id: 31, caseId: 4, position: 0, name: '簽約', amount: 108900, requestedAt: null, paidAt: null, paidRecordedAt: null,
    paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [],
  }

  function stubPayments(body: Record<string, unknown>) {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/link-states') || url.endsWith('/quotes')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse({ milestones: [], suggested: [], designFees: [], advances: [], unbilledAdvances: [], triggerTrades: [], ...body }))
      }),
    )
  }

  it('splits by the quote total, says milestones follow the quote and offers no billing yet', async () => {
    stubPayments({
      milestones: [planned, { ...planned, id: 32, position: 1, name: '木作進場', amount: 145200 }, { ...planned, id: 33, position: 2, name: '完工驗收', amount: 108900 }],
      splitBase: { total: 363000, basis: 'quote' },
    })
    render(<PaymentsTab caseData={{ ...caseData, summary: { ...caseData.summary, contractTotal: 0 } }} onChanged={() => undefined} />)

    expect(await screen.findByText(/報價還沒確認：金額改了，各期會照比例跟著調整/)).toBeInTheDocument()
    expect(screen.getByText(/依報價 NT\$ 363,000 計算/)).toBeInTheDocument()
    expect(screen.getByText(/合計 NT\$ 363,000／報價 NT\$ 363,000/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^請款/ })).toBeNull()
    const timeline = document.querySelector('.timeline') as HTMLElement
    expect(within(timeline).getAllByText(/^30%・/)).toHaveLength(2)
    expect(within(timeline).getByText(/^40%・/)).toBeInTheDocument()
  })

  it('shows the agreed share and the added change amount on a milestone after confirmation', async () => {
    stubPayments({
      milestones: [
        { ...planned, amount: 160900, trigger: { kind: 'quote_confirmed', metOn: '2026-12-02', ready: true }, adjustments: [{ changeOrderId: 5, changeOrderNumber: 1, changeOrderTitle: '吊櫃', amount: 52000 }] },
        { ...planned, id: 32, position: 1, name: '木作進場', amount: 145200 },
        { ...planned, id: 33, position: 2, name: '完工驗收', amount: 108900 },
      ],
      splitBase: { total: 415000, basis: 'contract' },
    })
    render(<PaymentsTab caseData={{ ...caseData, summary: { ...caseData.summary, contractTotal: 415000 } }} onChanged={() => undefined} />)

    const sum = await screen.findByRole('list', { name: '金額怎麼來的' })
    expect(within(sum).getAllByRole('listitem').map((line) => line.textContent)).toEqual(['原本 30% NT$ 108,900', '變更單 #1 吊櫃 +NT$ 52,000'])
    expect(screen.getByRole('button', { name: /^請款：簽約/ })).toBeInTheDocument()
  })
})
