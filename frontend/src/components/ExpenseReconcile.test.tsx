import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExpenseMatchCandidate, ExpenseStatementMatch } from '../api/types.ts'
import BankReconcilePage from '../pages/BankReconcilePage.tsx'

const recorded: ExpenseMatchCandidate = { id: 7, caseId: 1, caseName: '王宅', payee: '特力屋', trade: '', amount: 1200, spentOn: '2026-12-05', paid: true, paidOn: '2026-12-05', expectedPayOn: '', dayGap: 2 }
const payable: ExpenseMatchCandidate = { id: 8, caseId: 1, caseName: '王宅', payee: '冠軍建材', trade: '泥作', amount: 12600, spentOn: '2026-11-30', paid: false, paidOn: '', expectedPayOn: '2026-12-10', dayGap: 2 }

const firstMatch: ExpenseStatementMatch = {
  ignoredLines: 1,
  lines: [
    { line: 2, date: '2026-12-03', amount: 1200, merchant: '特力屋', text: '12/03 12/05 特力屋 1,200', status: 'recorded', recorded, possible: [] },
    { line: 3, date: '2026-12-08', amount: 12600, merchant: '冠軍建材', text: '12/08 12/09 冠軍建材 12,600', status: 'possible', recorded: null, possible: [payable] },
    { line: 4, date: '2026-12-10', amount: 8800, merchant: '全國電子', text: '12/10 12/11 全國電子 8,800', status: 'none', recorded: null, possible: [] },
  ],
}

function json(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

function stubFetch() {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url === '/api/bank-statements/match-expenses') {
      return json(firstMatch)
    }
    if (url === '/api/cases') {
      return json([{ id: 1, name: '王宅' }, { id: 2, name: '林宅' }])
    }
    if (url === '/api/crew-contacts') {
      return json([])
    }
    if (url === '/api/cases/2/expenses' && init?.method === 'POST') {
      return json({ id: 99, caseId: 2, payee: JSON.parse(String(init.body)).payee }, 201)
    }
    if (url === '/api/expenses/paid') {
      return json({ updated: 1 })
    }
    return json({})
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function pasteStatement() {
  render(
    <MemoryRouter initialEntries={['/money/reconcile?mode=expenses']}>
      <BankReconcilePage />
    </MemoryRouter>,
  )
  expect(screen.getByRole('button', { name: '支出' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.change(screen.getByLabelText('貼上信用卡或網銀支出明細'), { target: { value: 'card text' } })
  fireEvent.click(screen.getByRole('button', { name: '開始對帳' }))
  expect(await screen.findByText(/找到 3 筆支出：已記錄 1、可能是 1、沒記錄 1；略過 1 行/)).toBeInTheDocument()
}

describe('ExpenseReconcile', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows recorded, possible and missing lines without writing anything', async () => {
    const fetchMock = stubFetch()
    await pasteStatement()
    const body = fetchMock.mock.calls.find(([url]) => url === '/api/bank-statements/match-expenses')?.[1]?.body
    expect(JSON.parse(String(body))).toEqual({ text: 'card text' })
    const recordedLine = screen.getByLabelText('2026/12/3 NT$ 1,200')
    expect(within(recordedLine).getByText('已記錄')).toBeInTheDocument()
    expect(within(recordedLine).getByText(/王宅・特力屋（已記錄的支出（2026\/12\/5 付，差 2 天））/)).toBeInTheDocument()
    expect(within(recordedLine).queryByRole('button')).not.toBeInTheDocument()
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST').map(([url]) => url)).toEqual(['/api/bank-statements/match-expenses'])
  })

  it('matches again with the text behind the shown lines, not what was typed since', async () => {
    const fetchMock = stubFetch()
    await pasteStatement()
    fireEvent.change(screen.getByLabelText('貼上信用卡或網銀支出明細'), { target: { value: 'typed since' } })
    fireEvent.click(screen.getByRole('button', { name: '標記已付 NT$ 12,600' }))
    const matched = () => fetchMock.mock.calls.filter(([url]) => url === '/api/bank-statements/match-expenses').map(([, init]) => JSON.parse(String(init?.body)).text)
    await waitFor(() => expect(matched()).toEqual(['card text', 'card text']))
    expect(await screen.findByText(/✓ 已標記付款/)).toBeInTheDocument()
  })

  it('counts one transfer that paid several expenses as recorded and offers nothing to add', async () => {
    const together = [recorded, { ...recorded, id: 9, caseName: '林宅', amount: 3000 }]
    vi.stubGlobal('fetch', vi.fn((url: string) => json(url === '/api/bank-statements/match-expenses' ? { ignoredLines: 1, lines: [{ ...firstMatch.lines[0], amount: 4200, recorded: null, together }, firstMatch.lines[1], firstMatch.lines[2]] } : [])))
    await pasteStatement()
    const line = screen.getByText(/已記錄，2 筆一起付/)
    expect(within(line).getAllByRole('listitem')).toHaveLength(2)
    expect(line).toHaveTextContent('林宅')
    expect(within(line).queryByRole('button')).toBeNull()
  })

  it('says who an alias belongs to and that a shared name is never picked', async () => {
    const aliased = { ...payable, payee: '阿明水電', trade: '水電', crewName: '陳大明' }
    vi.stubGlobal('fetch', vi.fn((url: string) => json(url === '/api/bank-statements/match-expenses' ? { ignoredLines: 0, lines: [{ ...firstMatch.lines[1], contested: true, possible: [aliased] }] } : [])))
    render(
      <MemoryRouter initialEntries={['/money/reconcile?mode=expenses']}>
        <BankReconcilePage />
      </MemoryRouter>,
    )
    fireEvent.change(screen.getByLabelText('貼上信用卡或網銀支出明細'), { target: { value: 'card text' } })
    fireEvent.click(screen.getByRole('button', { name: '開始對帳' }))
    expect(await screen.findByText('王宅・阿明水電（陳大明） 水電')).toBeInTheDocument()
    expect(screen.getByText(/系統不會自動選/)).toBeInTheDocument()
  })

  it('lets the designer accept a nearby recorded expense without writing', async () => {
    const nearby = { ...recorded, id: 9, dayGap: 5 }
    const fetchMock = stubFetch()
    fetchMock.mockImplementation((url: string) =>
      url === '/api/bank-statements/match-expenses'
        ? json({ ignoredLines: 1, lines: [firstMatch.lines[0], { ...firstMatch.lines[2], status: 'possible', possible: [{ ...nearby, amount: 8800 }] }, firstMatch.lines[1]] })
        : json([]),
    )
    render(
      <MemoryRouter initialEntries={['/money/reconcile?mode=expenses']}>
        <BankReconcilePage />
      </MemoryRouter>,
    )
    fireEvent.change(screen.getByLabelText('貼上信用卡或網銀支出明細'), { target: { value: 'card text' } })
    fireEvent.click(screen.getByRole('button', { name: '開始對帳' }))
    const line = await screen.findByLabelText('2026/12/10 NT$ 8,800')
    expect(within(line).getByText(/差 5 天/)).toBeInTheDocument()
    fireEvent.click(within(line).getByRole('button', { name: '就是這筆，不用補記' }))
    expect(within(line).getByText('✓ 已記錄：王宅・特力屋')).toBeInTheDocument()
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1)
  })

  it('marks a matching unpaid payable paid on the statement date', async () => {
    const fetchMock = stubFetch()
    await pasteStatement()
    const line = screen.getByLabelText('2026/12/8 NT$ 12,600')
    expect(within(line).getByText('可能是')).toBeInTheDocument()
    expect(within(line).getByText(/應付款（2026\/11\/30 記，預計 2026\/12\/10 付）/)).toBeInTheDocument()
    fireEvent.click(within(line).getByRole('button', { name: '標記已付 NT$ 12,600' }))
    expect(await within(line).findByText('✓ 已標記付款：王宅・冠軍建材 泥作')).toBeInTheDocument()
    const paid = fetchMock.mock.calls.find(([url]) => url === '/api/expenses/paid')
    expect(JSON.parse(String(paid?.[1]?.body))).toEqual({ ids: [8], paidOn: '2026-12-08' })
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/bank-statements/match-expenses')).toHaveLength(2)
  })

  it('opens the new-expense form prefilled for a missing line after picking the case', async () => {
    const fetchMock = stubFetch()
    await pasteStatement()
    const line = screen.getByLabelText('2026/12/10 NT$ 8,800')
    expect(within(line).getByText('沒記錄')).toBeInTheDocument()
    fireEvent.click(within(line).getByRole('button', { name: '補記支出 NT$ 8,800' }))
    expect(within(line).queryByLabelText('付給誰')).not.toBeInTheDocument()
    await within(line).findByRole('option', { name: '林宅' })
    fireEvent.change(within(line).getByLabelText('記到哪裡'), { target: { value: '2' } })
    expect(await within(line).findByLabelText('付給誰')).toHaveValue('全國電子')
    expect(within(line).getByLabelText('金額（NT$）')).toHaveValue('8800')
    expect(within(line).getByLabelText('日期')).toHaveValue('2026-12-10')
    fireEvent.change(within(line).getByLabelText('工種（選填）'), { target: { value: '家電' } })
    fireEvent.click(within(line).getByRole('button', { name: '補記支出' }))
    expect(await within(line).findByText('✓ 已補記支出：林宅・全國電子')).toBeInTheDocument()
    const created = fetchMock.mock.calls.find(([url, init]) => url === '/api/cases/2/expenses' && init?.method === 'POST')
    expect(JSON.parse(String(created?.[1]?.body))).toMatchObject({ spentOn: '2026-12-10', payee: '全國電子', trade: '家電', amount: 8800, paid: true, paidOn: '2026-12-10' })
  })

  it('shows a line that is already a studio cost and records another one as a one-off cost', async () => {
    const rent: ExpenseMatchCandidate = { ...recorded, id: 5, studioCostId: 5, caseId: 0, caseName: '', payee: '房租', amount: 35000, spentOn: '2026-12-05', paidOn: '2026-12-05', dayGap: 0 }
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/bank-statements/match-expenses') {
          return json({ ...firstMatch, lines: [{ ...firstMatch.lines[0], amount: 35000, recorded: rent }, firstMatch.lines[1], firstMatch.lines[2]] })
        }
        if (url === '/api/studio-costs') {
          posted.push(JSON.parse(String(init?.body)))
          return json({ today: '2026-12-10', monthlyTotal: 0, savedId: 6, costs: [{ id: 6, name: '全國電子' }] }, 201)
        }
        return json(url === '/api/cases' ? [{ id: 1, name: '王宅' }] : [])
      }),
    )
    await pasteStatement()
    expect(screen.getByText(/已記錄：工作室開銷・房租（2026\/12\/5 付，同一天）/)).toBeInTheDocument()

    const line = screen.getByRole('listitem', { name: /2026\/12\/10/ })
    fireEvent.click(within(line).getByRole('button', { name: /補記支出/ }))
    fireEvent.change(within(line).getByLabelText('記到哪裡'), { target: { value: 'studio' } })
    fireEvent.click(within(line).getByRole('button', { name: '儲存' }))
    expect(await within(line).findByText('✓ 已記工作室開銷：全國電子')).toBeInTheDocument()
    expect(posted).toEqual([{ name: '全國電子', amount: 8800, day: 10, everyMonths: 0, fromMonth: '2026-12', lastMonth: '' }])
  })
})
