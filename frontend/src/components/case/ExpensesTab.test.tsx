import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { todayInTaipei } from '../../lib/format.ts'
import { forgetIssuesInvoices, rememberIssuesInvoices } from '../../lib/receiptNo.ts'
import type { Case, Expense } from '../../api/types.ts'
import ExpensesTab from './ExpensesTab.tsx'

const caseData = { id: 7, name: '陳宅', summary: { contractTotal: 300000, paidTotal: 90000 } } as Case

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const originalScrollIntoView = Element.prototype.scrollIntoView

describe('ExpensesTab', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    Element.prototype.scrollIntoView = originalScrollIntoView
    forgetIssuesInvoices()
  })

  it('records an input invoice number only when the studio issues invoices', async () => {
    rememberIssuesInvoices(true)
    const bodies: Record<string, unknown>[] = []
    let list: Expense[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          const body = JSON.parse(String(init.body))
          bodies.push(body)
          list = [{ ...body, id: 2, caseId: 7, advanceId: null, createdAt: '' }]
          return Promise.resolve(jsonResponse(list[0], 201))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/expenses') ? list : []))
      }),
    )
    const { unmount } = render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: '＋ 記一筆支出' }))
    fireEvent.change(screen.getByLabelText('付給誰'), { target: { value: '冠軍建材' } })
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '10500' } })
    const invoiceNo = screen.getByLabelText(/進項發票號碼/)
    fireEvent.change(invoiceNo, { target: { value: 'AB-1234567' } })
    fireEvent.blur(invoiceNo)
    expect(invoiceNo).toHaveValue('AB-1234567')
    fireEvent.click(screen.getByRole('button', { name: '記下支出' }))
    expect(await screen.findByText('進項發票號碼要是 2 個英文字母加 8 個數字，例如 AB-12345678')).toBeTruthy()
    expect(invoiceNo).toHaveAttribute('aria-invalid', 'true')
    expect(bodies).toHaveLength(0)
    fireEvent.change(invoiceNo, { target: { value: 'ab 1234-5678' } })
    fireEvent.blur(invoiceNo)
    expect(invoiceNo).toHaveValue('AB-12345678')
    expect(invoiceNo).not.toHaveAttribute('aria-invalid')
    fireEvent.click(screen.getByRole('button', { name: '記下支出' }))

    expect(await screen.findByText(/發票 AB-12345678/)).toBeTruthy()
    expect(bodies[0]).toMatchObject({ payee: '冠軍建材', amount: 10500, invoiceNo: 'AB-12345678' })
    unmount()

    rememberIssuesInvoices(false)
    list = []
    render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: '＋ 記一筆支出' }))
    expect(screen.queryByLabelText(/進項發票號碼/)).toBeNull()
  })

  it('records an expense and shows the margin', async () => {
    let list: Expense[] = [{ id: 1, caseId: 7, spentOn: '2026-12-01', payee: '阿明', trade: '水電', amount: 120000, note: '', paid: true, paidOn: '2026-12-04', photoIds: [5], reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '' }]
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/crew-contacts')) {
        return Promise.resolve(jsonResponse([]))
      }
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body))
        expect(body).toMatchObject({ payee: '冠軍建材', amount: 60000, trade: '', note: '', paid: false, paidOn: '', photoIds: [] })
        const created = { ...body, id: 2, caseId: 7, reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '' }
        list = [created, ...list]
        return Promise.resolve(jsonResponse(created, 201))
      }
      return Promise.resolve(jsonResponse(list))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)

    const figures = await screen.findByLabelText('收支')
    expect(await within(figures).findByText('目前・支出還沒記完（60%）')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '＋ 記一筆支出' }))
    fireEvent.change(screen.getByLabelText('付給誰'), { target: { value: '冠軍建材' } })
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '0' } })
    expect(screen.getByRole('alert').textContent).toContain('大於 0')
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '60,000' } })
    fireEvent.click(screen.getByLabelText(/還沒付/))
    fireEvent.click(screen.getByRole('button', { name: '記下支出' }))

    expect(await within(figures).findByText('目前・支出還沒記完（40%）')).toBeTruthy()
    expect(screen.getByRole('heading', { name: '依對象小計' })).toBeTruthy()
    expect(within(figures).getByText('其中還沒付')).toBeTruthy()
    expect(screen.getByRole('button', { name: '標記已付' })).toBeTruthy()
    expect(screen.getByText(/12\/4 付款/)).toBeTruthy()
    expect(screen.getByRole('img', { name: '阿明 收據 1' }).closest('a')).toHaveAttribute('href', '/api/photos/5')
  })

  it('suggests the matching contact for a near-miss payee and saves it as an alias', async () => {
    const contact = { id: 3, name: '阿明', trades: ['水電'], phone: '', lineId: '', note: '', aliases: [] as string[], lastWorkedOn: '', caseCount: 0 }
    const aliasBodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/crew-contacts/3/aliases')) {
          aliasBodies.push(JSON.parse(String(init?.body)))
          return Promise.resolve(jsonResponse({ ...contact, aliases: ['水電阿明'] }))
        }
        if (url.endsWith('/crew-contacts')) {
          return Promise.resolve(jsonResponse([contact]))
        }
        return Promise.resolve(jsonResponse([]))
      }),
    )
    render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: '＋ 記一筆支出' }))
    const payee = screen.getByLabelText('付給誰') as HTMLInputElement
    fireEvent.change(payee, { target: { value: '水電阿明' } })
    expect(await screen.findByText('是不是阿明？')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '改成阿明' }))
    expect(payee.value).toBe('阿明')
    expect((screen.getByLabelText('工種（選填）') as HTMLInputElement).value).toBe('水電')
    expect(screen.queryByText('是不是阿明？')).toBeNull()

    fireEvent.change(payee, { target: { value: '水電阿明' } })
    fireEvent.click(screen.getByRole('button', { name: '把「水電阿明」設為阿明的別名' }))
    await vi.waitFor(() => expect(screen.queryByText('是不是阿明？')).toBeNull())
    expect(aliasBodies).toEqual([{ alias: '水電阿明' }])
    expect(payee.value).toBe('水電阿明')
    expect(document.querySelector('#expense-payees option[value="水電阿明"]')?.getAttribute('label')).toBe('阿明的別名')
  })

  it('edits the paid date and clears it when marked unpaid', async () => {
    const expense: Expense = { id: 1, caseId: 7, spentOn: '2026-11-20', payee: '阿明', trade: '水電', amount: 50000, note: '', paid: true, paidOn: '2026-12-01', photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '' }
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/crew-contacts')) {
          return Promise.resolve(jsonResponse([]))
        }
        if (init?.method === 'PUT') {
          bodies.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse(expense))
        }
        return Promise.resolve(jsonResponse([expense]))
      }),
    )
    render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: '編輯' }))
    const paidOn = screen.getByLabelText(/付款日/) as HTMLInputElement
    expect(paidOn.value).toBe('2026-12-01')
    fireEvent.change(paidOn, { target: { value: '2026-11-28' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({ paid: true, paidOn: '2026-11-28' })

    fireEvent.click(await screen.findByRole('button', { name: '編輯' }))
    fireEvent.click(screen.getByLabelText(/還沒付/))
    expect(screen.queryByLabelText(/^付款日/)).toBeNull()
    const expected = screen.getByLabelText(/預計付款日/)
    fireEvent.change(expected, { target: { value: '2026-11-10' } })
    expect(screen.getByText('預計付款日不能早於支出日期')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '儲存' })).toBeDisabled()
    fireEvent.change(expected, { target: { value: '2026-12-10' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(bodies).toHaveLength(2))
    expect(bodies[1]).toMatchObject({ paid: false, paidOn: '', expectedPayOn: '2026-12-10' })
  })

  it('offers a LINE payment notice after marking one expense paid', async () => {
    let expense: Expense = { id: 1, caseId: 7, spentOn: '2026-12-01', payee: '阿明', trade: '水電', amount: 30000, note: '廚房插座移位與浴室抽風機管線全部重拉，含配電箱更換', paid: false, paidOn: '', photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '' }
    let body: unknown = null
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/crew-contacts')) {
          return Promise.resolve(jsonResponse([]))
        }
        if (init?.method === 'PUT') {
          body = JSON.parse(String(init.body))
          expense = { ...expense, paid: true, paidOn: '2026-12-02' }
          return Promise.resolve(jsonResponse(expense))
        }
        return Promise.resolve(jsonResponse([expense]))
      }),
    )
    render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: '標記已付' }))
    const paidOn = screen.getByLabelText(/付款日/) as HTMLInputElement
    expect(paidOn.value).toBe(todayInTaipei())
    expect(paidOn.max).toBe(todayInTaipei())
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.queryByLabelText(/^付款日/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '標記已付' }))
    fireEvent.change(screen.getByLabelText(/付款日/), { target: { value: '2026-12-02' } })
    fireEvent.click(screen.getByRole('button', { name: '確定已付' }))
    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(body).toMatchObject({ paid: true, paidOn: '2026-12-02' })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toMatch(/text=阿明師傅您好，以下款項已於 12\/2 匯出，共 NT\$ 30,000：\n・陳宅 水電 廚房插座移位與浴室抽風機管線全部重拉，含… NT\$ 30,000（12\/1）\n請查收，謝謝！$/)
    expect(screen.queryByRole('button', { name: '標記已付' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '先不用' }))
    expect(screen.queryByRole('link', { name: '傳到 LINE' })).toBeNull()
  })

  it('opens the form filled in from the crew schedule', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([]))))
    render(<ExpensesTab caseData={caseData} onChanged={() => undefined} prefill={{ payee: '阿明', trade: '水電' }} />)
    expect(((await screen.findByLabelText('付給誰')) as HTMLInputElement).value).toBe('阿明')
    expect((screen.getByLabelText('工種（選填）') as HTMLInputElement).value).toBe('水電')
    expect((screen.getByLabelText('金額（NT$）') as HTMLInputElement).value).toBe('')
  })

  it('opens the form with the unpaid day-labor pay filled in and editable', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([]))))
    render(<ExpensesTab caseData={caseData} onChanged={() => undefined} prefill={{ payee: '阿土', trade: '泥作', amount: 7500, note: '點工 5 工 × 每工 NT$ 2,500' }} />)
    const amount = (await screen.findByLabelText('金額（NT$）')) as HTMLInputElement
    expect(amount.value).toBe('7500')
    expect((screen.getByLabelText('備註（選填）') as HTMLInputElement).value).toBe('點工 5 工 × 每工 NT$ 2,500')
    fireEvent.change(amount, { target: { value: '5000' } })
    expect(amount.value).toBe('5000')
  })

  it('suggests directory crews first and fills the trade when one is picked', async () => {
    const posted: unknown[] = []
    const contacts = [{ id: 3, name: '小林', trades: ['木作', '油漆'], phone: '', lineId: '', note: '', aliases: [], lastWorkedOn: '', caseCount: 0 }]
    const past: Expense[] = [{ id: 1, caseId: 7, spentOn: '2026-12-01', payee: '冠軍建材', trade: '', amount: 5000, note: '', paid: true, paidOn: '2026-12-01', photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '' }]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({}, 201))
        }
        const url = String(input)
        if (url.endsWith('/crew-contacts')) {
          return Promise.resolve(jsonResponse(contacts))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/expenses') ? past : []))
      }),
    )
    render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: '＋ 記一筆支出' }))
    const payee = screen.getByLabelText('付給誰')
    await vi.waitFor(() => expect(document.querySelectorAll('#expense-payees option')).toHaveLength(2))
    const options = [...document.querySelectorAll('#expense-payees option')].map((option) => [option.getAttribute('value'), option.getAttribute('label')])
    expect(options).toEqual([
      ['小林', '師傅通訊錄・木作、油漆'],
      ['冠軍建材', null],
    ])

    fireEvent.change(payee, { target: { value: '小林' } })
    expect((screen.getByLabelText('工種（選填）') as HTMLInputElement).value).toBe('木作')
    fireEvent.change(screen.getByLabelText('工種（選填）'), { target: { value: '油漆' } })
    fireEvent.change(payee, { target: { value: '小林 ' } })
    expect((screen.getByLabelText('工種（選填）') as HTMLInputElement).value).toBe('油漆')
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '8000' } })
    fireEvent.click(screen.getByRole('button', { name: '記下支出' }))
    await vi.waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toMatchObject({ payee: '小林 ', trade: '油漆', amount: 8000 })
  })

  it('shows quoted budget against spending per trade', async () => {
    const quote = { id: 1, version: 1, status: 'confirmed', items: [{ trade: '水電', amount: 100000 }, { trade: '泥作', amount: 80000 }] }
    const expenses = [{ id: 1, caseId: 7, spentOn: '2026-12-01', payee: '阿明', trade: '水電', amount: 120000, note: '', paid: true, paidOn: '2026-12-01', photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '' }]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/quotes')) {
          return Promise.resolve(jsonResponse([quote]))
        }
        if (url.endsWith('/change-orders') || url.endsWith('/crew-contacts')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse(expenses))
      }),
    )
    render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
    const budgets = await screen.findByRole('region', { name: '各工種預算' })
    const rows = within(budgets).getAllByRole('listitem')
    expect(rows[0].textContent).toContain('水電')
    expect(rows[0].textContent).toContain('超支 NT$ 20,000')
    expect(rows[1].textContent).toContain('剩 NT$ 80,000')
  })

  it('compares estimated cost with actual spending per trade once the case is completed', async () => {
    const quote = {
      id: 1,
      version: 1,
      status: 'confirmed',
      items: [
        { trade: '水電', amount: 200000, quantityMilli: 1000, unitCost: 100000 },
        { trade: '木作', amount: 150000, quantityMilli: 1000, unitCost: 90000 },
        { trade: '泥作', amount: 80000, quantityMilli: 1000 },
      ],
    }
    const expense = (id: number, trade: string, amount: number) => ({ id, caseId: 7, spentOn: '2026-12-01', payee: '阿明', trade, amount, note: '', paid: true, paidOn: '2026-12-01', photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '' })
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/quotes')) {
          return Promise.resolve(jsonResponse([quote]))
        }
        if (url.endsWith('/change-orders') || url.endsWith('/crew-contacts')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse([expense(1, '水電', 120000), expense(2, '木作', 80000), expense(3, '泥作', 50000)]))
      }),
    )
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    render(
      <MemoryRouter initialEntries={['/cases/7?tab=expenses#cost-variance']}>
        <ExpensesTab caseData={{ ...caseData, acceptedAt: null, archivedAt: '2026-12-12T00:00:00Z' } as Case} onChanged={() => undefined} />
      </MemoryRouter>,
    )
    const table = await screen.findByRole('region', { name: '各工種預估成本對照' })
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalled())
    expect(scrollIntoView.mock.contexts[0]).toBe(table)
    expect(screen.queryByRole('region', { name: '各工種預算' })).toBeNull()
    const rows = within(table).getAllByRole('row')
    expect(rows.map((row) => row.textContent)).toEqual([
      '工種預估成本實際支出差額',
      '水電NT$ 100,000NT$ 120,000超支 NT$ 20,000',
      '泥作沒填成本NT$ 50,000—',
      '木作NT$ 90,000NT$ 80,000省 NT$ 10,000',
      '合計NT$ 190,000NT$ 250,000超支 NT$ 60,000',
    ])
    expect(within(rows[1]).getAllByRole('cell')[3]).toHaveClass('text-danger')
    expect(within(rows[2]).getAllByRole('cell')[3]).not.toHaveClass('text-danger')
    expect(within(rows[4]).getAllByRole('cell')[2]).not.toHaveClass('text-danger')
    expect(within(table).getByText('有 1 項報價沒填成本，那幾個工種的差額只供參考，不標紅。')).toBeInTheDocument()
  })

  it('shows the estimated margin from quote costs next to the current one', async () => {
    const quote = { id: 1, version: 1, status: 'confirmed', items: [{ trade: '水電', amount: 200000, quantityMilli: 1000, unitCost: 120000 }, { trade: '泥作', amount: 100000, quantityMilli: 1000 }] }
    const order = { id: 2, status: 'approved', items: [{ trade: '水電', amount: 50000, quantityMilli: 1000, unitCost: 30000 }] }
    const expenses = [{ id: 1, caseId: 7, spentOn: '2026-12-01', payee: '阿明', trade: '水電', amount: 60000, note: '', paid: true, paidOn: '2026-12-01', photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '' }]
    const stub = () =>
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/quotes')) {
          return Promise.resolve(jsonResponse([quote]))
        }
        if (url.endsWith('/change-orders')) {
          return Promise.resolve(jsonResponse([order]))
        }
        if (url.endsWith('/crew-contacts')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse(expenses))
      })
    vi.stubGlobal('fetch', stub())
    const running = { ...caseData, acceptedAt: null, archivedAt: null } as Case
    const { unmount } = render(<ExpensesTab caseData={running} onChanged={() => undefined} />)
    const figures = await screen.findByLabelText('收支')
    expect(await within(figures).findByText('預估毛利（50%）')).toBeTruthy()
    expect(within(figures).getByText('目前・支出還沒記完（80%）').parentElement).toHaveClass('figure-list__pending')
    expect(screen.getByText('報價還有 1 項沒填成本，實際毛利會比預估低。')).toBeTruthy()
    unmount()

    vi.stubGlobal('fetch', stub())
    render(
      <MemoryRouter>
        <ExpensesTab caseData={{ ...running, acceptedAt: '2026-12-10T00:00:00Z' }} onChanged={() => undefined} />
      </MemoryRouter>,
    )
    const accepted = await screen.findByLabelText('收支')
    expect((await within(accepted).findByText('實際毛利（80%）')).parentElement).toHaveClass('figure-list__total')
    expect(await within(accepted).findByText('預估毛利（50%）')).toBeTruthy()
  })

  it('says the quote has no costs instead of an estimate', async () => {
    const expenses = [{ id: 1, caseId: 7, spentOn: '2026-12-01', payee: '阿明', trade: '水電', amount: 60000, note: '', paid: true, paidOn: '2026-12-01', photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '' }]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/quotes') || url.endsWith('/change-orders') || url.endsWith('/crew-contacts')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse(expenses))
      }),
    )
    render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
    const figures = await screen.findByLabelText('收支')
    expect(await within(figures).findByText('報價沒填成本')).toBeTruthy()
    expect(within(figures).getByText('目前・支出還沒記完（80%）')).toBeTruthy()
  })

  it('keeps advances out of costs and reminds to bill them', async () => {
    const labour: Expense = { id: 1, caseId: 7, spentOn: '2026-12-01', payee: '阿明', trade: '水電', amount: 120000, note: '', paid: true, paidOn: '2026-12-01', photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '' }
    const fridge: Expense = { ...labour, id: 2, payee: '全國電子', trade: '', amount: 32000, note: '冰箱', reimbursable: true }
    const tiles: Expense = { ...labour, id: 3, payee: '冠軍建材', trade: '', amount: 18000, reimbursable: true, advanceId: 9 }
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({ ...fridge, id: 4 }, 201))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/expenses') ? [labour, fridge, tiles] : []))
      }),
    )
    render(
      <MemoryRouter>
        <ExpensesTab caseData={caseData} onChanged={() => undefined} />
      </MemoryRouter>,
    )
    const figures = await screen.findByLabelText('收支')
    expect(await within(figures).findByText('目前・支出還沒記完（60%）')).toBeTruthy()
    expect(within(figures).getByText('代墊款（不算成本）').nextSibling).toHaveTextContent('NT$ 50,000')
    expect(screen.getByRole('status')).toHaveTextContent('還有 1 筆代墊款 NT$ 32,000 沒向業主請款')
    expect(screen.getByRole('link', { name: '到「業主請款」請款' })).toHaveAttribute('href', '/cases/7?tab=payments')
    expect(screen.getByText('代墊・未請款')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: '刪除' })).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: '＋ 記一筆支出' }))
    fireEvent.change(screen.getByLabelText('付給誰'), { target: { value: '全國電子' } })
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '25000' } })
    fireEvent.click(screen.getByLabelText(/代墊（/))
    expect(screen.getByText(/看不到收據照片/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '記下支出' }))
    await vi.waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toMatchObject({ payee: '全國電子', amount: 25000, reimbursable: true })
  })
})
