import { fireEvent, render as renderPlain, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { todayInTaipei } from '../../lib/format.ts'
import { forgetIssuesInvoices, rememberIssuesInvoices } from '../../lib/receiptNo.ts'
import type { Case, Expense } from '../../api/types.ts'
import { makeProfit, makeTrade } from '../../test/caseProfit.ts'
import ExpensesTab from './ExpensesTab.tsx'
import { findRowMenu, openRowMenu, pickFromRowMenu } from '../../test/rowMenu.ts'

function render(tab: ReactElement) {
  return renderPlain(tab, { wrapper: MemoryRouter })
}

const caseData = { id: 7, name: '陳宅', summary: { contractTotal: 300000, paidTotal: 90000 } } as Case

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const originalScrollIntoView = Element.prototype.scrollIntoView

describe('ExpensesTab', () => {
  it('asks before recording by hand the pay a crew has already claimed', async () => {
    const claim = { id: 4, caseId: 7, trade: '水電', crewName: '阿明師傅', claimant: '阿明', amount: 36000, status: 'pending' }
    const contacts = [{ id: 1, name: '阿明師傅', aliases: ['小明'], trades: ['水電'] }]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        return Promise.resolve(jsonResponse(url.endsWith('/crew-claims') ? [{ ...claim, id: 3, amount: 5000, status: 'recorded' }, claim] : url.endsWith('/crew-contacts') ? contacts : []))
      }),
    )
    render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: '記一筆支出' }))
    fireEvent.change(screen.getByLabelText('付給誰'), { target: { value: '小明' } })
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '5000' } })
    expect(await screen.findByText(/已經記成支出，是同一筆就不要再記一次/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '不是同一筆，記下支出' })).toHaveClass('button--secondary')
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '7000' } })
    expect(screen.getByRole('button', { name: '記下支出' })).toBeVisible()
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '3.6萬' } })
    expect(await screen.findByRole('link', { name: '去記那筆請款' })).toHaveAttribute('href', '/cases/7?tab=expenses#crew-claims')
    expect(screen.getByRole('button', { name: '不是同一筆，記下支出' })).toHaveClass('button--secondary')
    fireEvent.click(screen.getByRole('link', { name: '去記那筆請款' }))
    expect(screen.queryByLabelText('付給誰')).toBeNull()
  })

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
    fireEvent.click(await screen.findByRole('button', { name: '記一筆支出' }))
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
    fireEvent.click(await screen.findByRole('button', { name: '記一筆支出' }))
    expect(screen.queryByLabelText(/進項發票號碼/)).toBeNull()
  })

  it('records an expense and adds it to the total', async () => {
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
    await waitFor(() => expect(within(figures).getByText('支出合計').nextSibling).toHaveTextContent('NT$ 120,000'))

    fireEvent.click(screen.getByRole('button', { name: '記一筆支出' }))
    fireEvent.change(screen.getByLabelText('付給誰'), { target: { value: '冠軍建材' } })
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '0' } })
    expect(screen.getByRole('alert').textContent).toContain('大於 0')
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '60,000' } })
    fireEvent.click(screen.getByLabelText(/還沒付/))
    fireEvent.click(screen.getByRole('button', { name: '記下支出' }))

    await waitFor(() => expect(within(figures).getByText('支出合計').nextSibling).toHaveTextContent('NT$ 180,000'))
    expect(within(figures).getByText('其中還沒付')).toBeTruthy()
    expect(screen.getByRole('button', { name: '標記已付：冠軍建材 NT$ 60,000' })).toBeInTheDocument()
    expect(screen.getByText(/12\/4 付款/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^看收據：阿明/ }))
    const receipt = await screen.findByRole('dialog')
    expect(within(receipt).getByRole('img')).toHaveAttribute('src', expect.stringMatching(/^\/api\/photos\/5\?/))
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
    fireEvent.click(await screen.findByRole('button', { name: '記一筆支出' }))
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
    await findRowMenu('阿明')
    pickFromRowMenu('編輯')
    const paidOn = screen.getByLabelText(/付款日/) as HTMLInputElement
    expect(paidOn.value).toBe('2026-12-01')
    fireEvent.change(paidOn, { target: { value: '2026-11-28' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({ paid: true, paidOn: '2026-11-28' })

    await findRowMenu('阿明')
    pickFromRowMenu('編輯')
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

  describe('paying from the list', () => {
    function stubPaying() {
      let expense: Expense = { id: 1, caseId: 7, spentOn: '2026-12-01', payee: '阿明', trade: '水電', amount: 30000, note: '廚房插座移位與浴室抽風機管線全部重拉，含配電箱更換', paid: false, paidOn: '', photoIds: [], reimbursable: false, expectedPayOn: '2026-12-20', invoiceNo: '', advanceId: null, createdAt: '', mayWithhold: true }
      const bodies: Partial<Expense>[] = []
      vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
          if (init?.method === 'PUT') {
            const body = JSON.parse(String(init.body))
            bodies.push(body)
            expense = { ...expense, ...body, mayWithhold: !body.paid }
            return Promise.resolve(jsonResponse(expense))
          }
          return Promise.resolve(jsonResponse(String(input).endsWith('/expenses') ? [expense] : []))
        }),
      )
      return bodies
    }

    const payButton = { name: '標記已付：阿明 NT$ 30,000' }

    it('pays today in one tap and takes it back with undo', async () => {
      const bodies = stubPaying()
      render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
      const pay = await screen.findByRole('button', payButton)
      expect(screen.getByText(/付款前先問記帳士：2 萬以上/)).toBeInTheDocument()
      fireEvent.click(pay)
      const notice = await screen.findByRole('complementary', { name: '剛付的款' })
      await waitFor(() => expect(screen.queryByText(/付款前先問記帳士/)).toBeNull())
      expect(bodies[0]).toMatchObject({ paid: true, paidOn: todayInTaipei() })
      await waitFor(() => expect(screen.queryByRole('button', payButton)).toBeNull())
      fireEvent.click(within(notice).getByRole('button', { name: '復原付款：阿明 NT$ 30,000' }))
      expect(await screen.findByRole('button', payButton)).toBeInTheDocument()
      expect(bodies[1]).toMatchObject({ paid: false, paidOn: '', expectedPayOn: '2026-12-20' })
      expect(screen.queryByRole('complementary', { name: '剛付的款' })).toBeNull()
    })

    it('pays on another day from the menu and then offers the LINE notice', async () => {
      const bodies = stubPaying()
      render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
      await findRowMenu('阿明')
      pickFromRowMenu('選付款日')
      const paidOn = screen.getByLabelText(/付款日/) as HTMLInputElement
      expect(paidOn.value).toBe(todayInTaipei())
      expect(paidOn.max).toBe(todayInTaipei())
      fireEvent.click(screen.getByRole('button', { name: '取消' }))
      expect(screen.queryByLabelText(/^付款日/)).toBeNull()
      pickFromRowMenu('選付款日')
      fireEvent.change(screen.getByLabelText(/付款日/), { target: { value: '2026-12-02' } })
      fireEvent.click(screen.getByRole('button', { name: '確定已付' }))
      fireEvent.click(await screen.findByRole('button', { name: '通知對方：阿明 NT$ 30,000' }))
      const line = await screen.findByRole('link', { name: '傳到 LINE' })
      expect(bodies[0]).toMatchObject({ paid: true, paidOn: '2026-12-02' })
      expect(decodeURIComponent(line.getAttribute('href') ?? '')).toMatch(/text=阿明師傅您好，以下款項已於 12\/2 匯出，共 NT\$ 30,000：\n・陳宅 水電 廚房插座移位與浴室抽風機管線全部重拉，含… NT\$ 30,000（12\/1）\n請查收，謝謝！$/)
      expect(screen.queryByRole('complementary', { name: '剛付的款' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: '先不用' }))
      expect(screen.queryByRole('link', { name: '傳到 LINE' })).toBeNull()
    })
  })

  it('lists unpaid ones first, then paid ones by month, and filters by trade, payee and unpaid', async () => {
    const paid = (id: number, spentOn: string, payee: string, trade: string, amount: number): Expense => ({ id, caseId: 7, spentOn, payee, trade, amount, note: '', paid: true, paidOn: spentOn, photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '' })
    const list = [
      { ...paid(1, '2026-12-05', '阿明', '水電', 40000), paid: false, paidOn: '' },
      paid(2, '2026-12-03', '冠軍建材', '', 18000),
      paid(3, '2026-12-01', '阿明', '水電', 30000),
      paid(4, '2026-11-20', '阿土', '泥作', 50000),
      paid(5, '2026-11-10', '阿土', '泥作', 20000),
      paid(6, '2026-10-30', '小陳', '拆除', 25000),
    ]
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/expenses') ? list : []))))
    render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
    const section = await screen.findByRole('region', { name: '支出明細' })
    const heads = () => within(section).getAllByRole('heading', { level: 3 }).map((head) => head.textContent?.replaceAll('\u00a0', ' '))
    expect(heads()).toEqual(['還沒付 1 筆NT$ 40,000', '2026 年 12 月 2 筆NT$ 48,000', '2026 年 11 月 2 筆NT$ 70,000', '2026 年 10 月 1 筆NT$ 25,000'])
    expect(within(section).queryByRole('list', { name: '支出明細：2026 年 11 月' })).toBeNull()
    fireEvent.click(within(section).getByRole('button', { name: /^2026 年 11 月/ }))
    expect(within(within(section).getByRole('list', { name: '支出明細：2026 年 11 月' })).getAllByRole('listitem')).toHaveLength(2)

    fireEvent.change(screen.getByLabelText('依工種看'), { target: { value: '水電' } })
    expect(within(section).getByRole('status')).toHaveTextContent('2 筆，共 NT$ 70,000')
    fireEvent.click(screen.getByRole('button', { name: '未付 1' }))
    expect(within(section).getByRole('status')).toHaveTextContent('1 筆，共 NT$ 40,000')
    fireEvent.click(screen.getByRole('button', { name: '看全部' }))
    expect(heads()).toHaveLength(4)
    fireEvent.change(screen.getByLabelText('依對象看'), { target: { value: '阿土' } })
    expect(heads()).toEqual(['2026 年 11 月 2 筆NT$ 70,000'])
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

  describe('recording with the least typing', () => {
    const contacts = [
      { id: 3, name: '小林', trades: ['木作'], phone: '', lineId: '', note: '', aliases: [], lastWorkedOn: '', caseCount: 0 },
      { id: 4, name: '阿土', trades: ['泥作'], phone: '', lineId: '', note: '', aliases: [], lastWorkedOn: '', caseCount: 0 },
    ]

    function stubStudio() {
      const posted: Record<string, unknown>[] = []
      vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
          if (init?.method === 'POST') {
            posted.push(JSON.parse(String(init.body)))
            return Promise.resolve(jsonResponse({ id: 9 }, 201))
          }
          const path = String(input).replace('/api', '')
          const today = todayInTaipei()
          const known: Record<string, unknown> = {
            '/crew-contacts': contacts,
            '/expense-payees': [{ payee: '阿土', trade: '泥作', times: 4 }, { payee: '冠軍建材', trade: '', times: 2 }],
            '/cases/7/schedule': [{ id: 1, caseId: 7, trade: '木作', crewName: '小林', startsOn: today, endsOn: today, doneAt: null }],
          }
          return Promise.resolve(jsonResponse(known[path] ?? []))
        }),
      )
      return posted
    }

    const more = () => screen.getByText('更多').closest('details') as HTMLDetailsElement

    it('asks for the amount, a usual payee and the receipt, and keeps the rest folded with what it is set to', async () => {
      const posted = stubStudio()
      render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
      fireEvent.click(await screen.findByRole('button', { name: '記一筆支出' }))
      const picks = await screen.findByRole('group', { name: '常付的對象' })
      expect(within(picks).getAllByRole('button').map((pick) => pick.textContent)).toEqual(['小林', '阿土', '冠軍建材', '五金行', '建材行', '水電材料行', '燈具行'])
      expect(screen.getByLabelText('拍收據或發票')).toBeVisible()
      expect(more()).not.toHaveAttribute('open')
      expect(within(more()).getByText('今天・已付')).toBeVisible()

      fireEvent.click(screen.getByRole('button', { name: '還缺金額' }))
      expect(screen.getByLabelText('金額（NT$）')).toHaveFocus()
      fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '8000' } })
      fireEvent.click(within(picks).getByRole('button', { name: '小林' }))
      expect(within(picks).getByRole('button', { name: '小林' })).toHaveAttribute('aria-pressed', 'true')
      expect(within(more()).getByText('今天・已付・木作')).toBeVisible()
      fireEvent.click(screen.getByRole('button', { name: '記下支出' }))
      await waitFor(() => expect(posted).toHaveLength(1))
      expect(posted[0]).toMatchObject({ amount: 8000, payee: '小林', trade: '木作', spentOn: todayInTaipei(), paid: true })
    })

    it('does not leave the trade of the crew on a supplier picked after it', async () => {
      const posted = stubStudio()
      render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
      fireEvent.click(await screen.findByRole('button', { name: '記一筆支出' }))
      const picks = await screen.findByRole('group', { name: '常付的對象' })
      fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '500' } })
      fireEvent.click(within(picks).getByRole('button', { name: '小林' }))
      fireEvent.click(within(picks).getByRole('button', { name: '阿土' }))
      expect(screen.getByLabelText('工種（選填）')).toHaveValue('泥作')
      fireEvent.click(within(picks).getByRole('button', { name: '五金行' }))
      expect(screen.getByLabelText('工種（選填）')).toHaveValue('')
      fireEvent.change(screen.getByLabelText('工種（選填）'), { target: { value: '木作' } })
      fireEvent.click(within(picks).getByRole('button', { name: '冠軍建材' }))
      fireEvent.click(screen.getByRole('button', { name: '記下支出' }))
      await waitFor(() => expect(posted).toHaveLength(1))
      expect(posted[0]).toMatchObject({ payee: '冠軍建材', trade: '木作' })
    })

    it('opens the fold when a folded field is wrong', async () => {
      const posted = stubStudio()
      rememberIssuesInvoices(true)
      render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
      fireEvent.click(await screen.findByRole('button', { name: '記一筆支出' }))
      fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '500' } })
      fireEvent.change(screen.getByLabelText('付給誰'), { target: { value: '五金行' } })
      fireEvent.change(screen.getByLabelText('日期'), { target: { value: '' } })
      fireEvent.click(within(more()).getByText('更多'))
      fireEvent.click(within(more()).getByText('更多'))
      fireEvent.click(screen.getByRole('button', { name: '還缺日期' }))
      expect(await screen.findByText('請選日期')).toBeVisible()
      expect(screen.getByLabelText('日期')).toHaveFocus()
      expect(posted).toHaveLength(0)
    })

    it('opens the fold for a prefilled note, and leaves the chips out when the payee is known', async () => {
      stubStudio()
      const { unmount } = render(<ExpensesTab caseData={caseData} onChanged={() => undefined} prefill={{ payee: '阿土', trade: '泥作', amount: 7500, note: '點工 5 工 × 每工 NT$ 1,500' }} />)
      expect(await screen.findByLabelText('備註（選填）')).toBeVisible()
      expect(screen.queryByRole('group', { name: '常付的對象' })).toBeNull()
      unmount()
      render(<ExpensesTab caseData={caseData} onChanged={() => undefined} prefill={{ payee: '阿土', trade: '泥作' }} />)
      expect(await screen.findByText('今天・已付・泥作')).toBeVisible()
      expect(more()).not.toHaveAttribute('open')
    })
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
    fireEvent.click(await screen.findByRole('button', { name: '記一筆支出' }))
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

  it('compares estimated cost with actual spending per trade once the case is completed', async () => {
    const profit = makeProfit({
      completed: true,
      trades: [makeTrade('水電', { quoted: 200000, estimatedCost: 100000, spent: 120000 }), makeTrade('木作', { quoted: 150000, estimatedCost: 90000, spent: 80000 }), makeTrade('泥作', { quoted: 80000, missingCost: 1, spent: 50000 }), makeTrade('拆除')],
    })
    const expense = (id: number, trade: string, amount: number) => ({ id, caseId: 7, spentOn: '2026-12-01', payee: '阿明', trade, amount, note: '', paid: true, paidOn: '2026-12-01', photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '' })
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/profit')) {
          return Promise.resolve(jsonResponse(profit))
        }
        if (url.endsWith('/crew-contacts')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse([expense(1, '水電', 120000), expense(2, '木作', 80000), expense(3, '泥作', 50000)]))
      }),
    )
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    renderPlain(
      <MemoryRouter initialEntries={['/cases/7?tab=expenses#cost-variance']}>
        <ExpensesTab caseData={{ ...caseData, acceptedAt: null, archivedAt: '2026-12-12T00:00:00Z' } as Case} onChanged={() => undefined} />
      </MemoryRouter>,
    )
    const table = await screen.findByRole('region', { name: '各工種預估成本對照' })
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalled())
    expect(scrollIntoView.mock.contexts[0]).toBe(table)
    const rows = within(table).getAllByRole('row')
    expect(rows.map((row) => row.textContent)).toEqual([
      '工種預估成本實際支出差額',
      '水電100,000120,000超支 20,000',
      '泥作沒填成本50,000—',
      '木作90,00080,000省 10,000',
      '合計190,000250,000超支 60,000',
    ])
    expect(within(rows[1]).getAllByRole('cell')[3]).toHaveClass('text-danger')
    expect(within(rows[2]).getAllByRole('cell')[3]).not.toHaveClass('text-danger')
    expect(within(rows[4]).getAllByRole('cell')[2]).not.toHaveClass('text-danger')
    expect(within(table).getByText('有 1 項報價沒填成本，那幾個工種的差額只供參考，不標紅。')).toBeInTheDocument()
  })

  it('shows the expected margin before acceptance and the actual one afterwards', async () => {
    const profit = makeProfit({ revenue: 300000, cost: 150000, profit: 150000, trades: [makeTrade('水電', { estimatedCost: 150000, cost: 150000, agreedLeft: 20000, missingCost: 1 })] })
    const spent = [{ id: 1, caseId: 7, spentOn: '2026-12-01', payee: '阿明', trade: '水電', amount: 60000, note: '', paid: true, paidOn: '2026-12-01', photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '' }]
    const stub = (completed: boolean) =>
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        return Promise.resolve(jsonResponse(url.endsWith('/profit') ? { ...profit, completed, ...(completed && { finishedCost: 140000, unrecordedTrades: ['泥作'] }) } : url.endsWith('/expenses') ? spent : []))
      })
    const tab = (shown: Partial<Case>) =>
      renderPlain(
        <MemoryRouter>
          <ExpensesTab caseData={{ ...caseData, ...shown } as Case} onChanged={() => undefined} />
        </MemoryRouter>,
      )
    vi.stubGlobal('fetch', stub(false))
    const { unmount } = tab({ acceptedAt: null, archivedAt: null })
    expect(await screen.findByText('NT$ 150,000（50%）')).toBeInTheDocument()
    expect(screen.queryByText(/實際毛利/)).toBeNull()
    expect(screen.queryByText('還沒記的支出')).toBeNull()
    unmount()

    vi.stubGlobal('fetch', stub(true))
    tab({ acceptedAt: '2026-12-10T00:00:00Z' })
    const figures = await screen.findByLabelText('收支')
    const margin = (await within(figures).findByText('毛利（支出還沒記齊）')).parentElement
    expect(margin).toHaveClass('figure-list__total')
    expect(margin).toHaveTextContent('約 NT$ 160,000')
    expect(within(figures).getByText('還沒記的支出').parentElement).toHaveTextContent('NT$ 80,000')
    expect(within(figures).getByText('還沒記的支出').parentElement?.nextElementSibling).toBe(margin)
    expect(within(figures).queryByText(/實際毛利/)).toBeNull()
    expect(screen.getByText('泥作還沒記支出，先照報價成本算。')).toBeInTheDocument()
    expect(await within(figures).findByText('報價毛利最多（50%）')).toBeInTheDocument()
    expect(screen.getByText('報價還有 1 項沒填成本。')).toBeInTheDocument()
    expect(screen.getByText(/師傅請款待核對或談好還沒請款/)).toHaveTextContent('NT$ 20,000')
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
    renderPlain(
      <MemoryRouter>
        <ExpensesTab caseData={caseData} onChanged={() => undefined} />
      </MemoryRouter>,
    )
    const figures = await screen.findByLabelText('收支')
    await waitFor(() => expect(within(figures).getByText('支出合計').nextSibling).toHaveTextContent('NT$ 120,000'))
    expect(within(figures).getByText('代墊款（不算成本）').nextSibling).toHaveTextContent('NT$ 50,000')
    expect(screen.getByRole('link', { name: /^代墊款 1 筆 NT\$\s32,000 還沒向業主請款/ })).toHaveAttribute('href', '/cases/7?tab=payments')
    expect(screen.getByText('代墊・未請款')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /^更多：/ })).toHaveLength(3)
    expect(within(openRowMenu({ about: '冠軍建材' })).queryByRole('menuitem', { name: '刪除' })).toBeNull()
    expect(within(openRowMenu({ about: '全國電子' })).getByRole('menuitem', { name: '刪除' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '記一筆支出' }))
    fireEvent.change(screen.getByLabelText('付給誰'), { target: { value: '全國電子' } })
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '25000' } })
    fireEvent.click(screen.getByLabelText(/代墊（/))
    expect(screen.getByText(/看不到收據照片/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '記下支出' }))
    await vi.waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toMatchObject({ payee: '全國電子', amount: 25000, reimbursable: true })
  })
})
