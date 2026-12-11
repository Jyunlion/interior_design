import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, Expense } from '../../api/types.ts'
import ExpensesTab from './ExpensesTab.tsx'

const caseData = { id: 7, name: '陳宅', summary: { contractTotal: 300000, paidTotal: 90000 } } as Case

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('ExpensesTab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('records an expense and shows the margin', async () => {
    let list: Expense[] = [{ id: 1, caseId: 7, spentOn: '2026-12-01', payee: '阿明', trade: '水電', amount: 120000, note: '', paid: true, paidOn: '2026-12-04', photoIds: [5], createdAt: '' }]
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body))
        expect(body).toMatchObject({ payee: '冠軍建材', amount: 60000, trade: '', note: '', paid: false, paidOn: '', photoIds: [] })
        const created = { ...body, id: 2, caseId: 7, createdAt: '' }
        list = [created, ...list]
        return Promise.resolve(jsonResponse(created, 201))
      }
      return Promise.resolve(jsonResponse(list))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)

    const figures = await screen.findByLabelText('收支')
    expect(await within(figures).findByText('毛利（60%）')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '＋ 記一筆支出' }))
    fireEvent.change(screen.getByLabelText('付給誰'), { target: { value: '冠軍建材' } })
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '0' } })
    expect(screen.getByRole('alert').textContent).toContain('大於 0')
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '60,000' } })
    fireEvent.click(screen.getByLabelText(/還沒付/))
    fireEvent.click(screen.getByRole('button', { name: '記下支出' }))

    expect(await within(figures).findByText('毛利（40%）')).toBeTruthy()
    expect(screen.getByRole('heading', { name: '依對象小計' })).toBeTruthy()
    expect(within(figures).getByText('其中還沒付')).toBeTruthy()
    expect(screen.getByRole('button', { name: '標記已付' })).toBeTruthy()
    expect(screen.getByText(/12\/4 付款/)).toBeTruthy()
    expect(screen.getByRole('img', { name: '阿明 收據 1' }).closest('a')).toHaveAttribute('href', '/api/photos/5')
  })

  it('edits the paid date and clears it when marked unpaid', async () => {
    const expense: Expense = { id: 1, caseId: 7, spentOn: '2026-11-20', payee: '阿明', trade: '水電', amount: 50000, note: '', paid: true, paidOn: '2026-12-01', photoIds: [], createdAt: '' }
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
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
    expect(screen.queryByLabelText(/付款日/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(bodies).toHaveLength(2))
    expect(bodies[1]).toMatchObject({ paid: false, paidOn: '' })
  })

  it('opens the form filled in from the crew schedule', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([]))))
    render(<ExpensesTab caseData={caseData} onChanged={() => undefined} prefill={{ payee: '阿明', trade: '水電' }} />)
    expect(((await screen.findByLabelText('付給誰')) as HTMLInputElement).value).toBe('阿明')
    expect((screen.getByLabelText('工種（選填）') as HTMLInputElement).value).toBe('水電')
    expect((screen.getByLabelText('金額（NT$）') as HTMLInputElement).value).toBe('')
  })

  it('shows quoted budget against spending per trade', async () => {
    const quote = { id: 1, version: 1, status: 'confirmed', items: [{ trade: '水電', amount: 100000 }, { trade: '泥作', amount: 80000 }] }
    const expenses = [{ id: 1, caseId: 7, spentOn: '2026-12-01', payee: '阿明', trade: '水電', amount: 120000, note: '', paid: true, paidOn: '2026-12-01', photoIds: [], createdAt: '' }]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/quotes')) {
          return Promise.resolve(jsonResponse([quote]))
        }
        if (url.endsWith('/change-orders')) {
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
})
