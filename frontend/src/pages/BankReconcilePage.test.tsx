import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BankMatchCandidate, BankStatementMatch } from '../api/types.ts'
import BankReconcilePage from './BankReconcilePage.tsx'

const older: BankMatchCandidate = { kind: 'milestone', id: 11, milestoneId: 11, caseId: 1, caseName: '林宅', clientName: '林小姐', name: '第 1 期', amount: 50000, accountLast5: '', reportedBy: '' }
const newer: BankMatchCandidate = { ...older, id: 12, milestoneId: 12, caseId: 2, caseName: '張宅', clientName: '張太太' }
const report: BankMatchCandidate = { kind: 'report', id: 5, milestoneId: 9, caseId: 3, caseName: '陳宅', clientName: '陳先生', name: '第 2 期', amount: 30000, accountLast5: '12345', reportedBy: '陳先生' }

const firstMatch: BankStatementMatch = {
  ignoredLines: 1,
  lines: [
    { line: 2, date: '2026-12-10', amount: 30000, tail: '12345', text: '2026/12/10 跨行轉入 30,000', confidence: 'amount_tail', suggestion: report, nameMatch: false, alternatives: [], recorded: null },
    { line: 3, date: '2026-12-11', amount: 50000, tail: '', text: '2026/12/11 轉帳 50,000', confidence: 'amount', suggestion: older, nameMatch: false, alternatives: [newer], recorded: null },
    { line: 4, date: '2026-12-12', amount: 77777, tail: '', text: '2026/12/12 匯入 77,777', confidence: 'none', suggestion: null, nameMatch: false, alternatives: [], recorded: null },
  ],
}

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/money/reconcile']}>
      <BankReconcilePage />
    </MemoryRouter>,
  )
}

describe('BankReconcilePage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('names the case a same-amount deposit was already recorded on', async () => {
    const recorded = { caseId: 7, caseName: '信義區住宅', clientName: '林小姐', name: '第 1 期' }
    vi.stubGlobal('fetch', vi.fn(() => json({ ...firstMatch, lines: [{ ...firstMatch.lines[2], confidence: 'recorded', recorded }] })))
    renderPage()

    fireEvent.change(screen.getByLabelText('貼上網銀入帳明細'), { target: { value: 'pasted text' } })
    fireEvent.click(screen.getByRole('button', { name: '開始對帳' }))
    expect(await screen.findByText('同一天已記過相同金額：信義區住宅・林小姐 第 1 期。')).toBeInTheDocument()
  })

  it('suggests a match per deposit and records only the one the designer taps', async () => {
    const afterConfirm: BankStatementMatch = { ...firstMatch, lines: firstMatch.lines.map((l) => (l.line === 3 ? { ...l, confidence: 'recorded', suggestion: null, alternatives: [], recorded: null } : l)) }
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/bank-statements/match') {
        return json(fetchMock.mock.calls.filter(([u]) => u === url).length > 1 ? afterConfirm : firstMatch)
      }
      expect(init?.method).toBe('POST')
      return json({})
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()

    const start = screen.getByRole('button', { name: '開始對帳' })
    expect(start).toBeDisabled()
    fireEvent.change(screen.getByLabelText('貼上網銀入帳明細'), { target: { value: 'pasted text' } })
    fireEvent.click(start)

    expect(await screen.findByText(/找到 3 筆存入：金額＋末五碼 1、只有金額 1、同金額多筆 0、部分收款 0、找不到 1、已記錄 0；略過 1 行/)).toBeInTheDocument()
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ text: 'pasted text' })
    const tailLine = screen.getByLabelText('2026/12/10 NT$ 30,000')
    expect(within(tailLine).getByText('金額＋末五碼')).toBeInTheDocument()
    expect(within(tailLine).getByText(/陳先生回報匯款，末五碼 12345/)).toBeInTheDocument()
    const noneLine = screen.getByLabelText('2026/12/12 NT$ 77,777')
    expect(within(noneLine).getByText('找不到')).toBeInTheDocument()
    expect(within(noneLine).queryByRole('button', { name: /確認/ })).not.toBeInTheDocument()
    expect(fetchMock.mock.calls.every(([url]) => url === '/api/bank-statements/match')).toBe(true)

    const amountLine = screen.getByLabelText('2026/12/11 NT$ 50,000')
    expect(within(amountLine).getByText('只有金額')).toBeInTheDocument()
    fireEvent.change(within(amountLine).getByLabelText('金額相同的其他待收款'), { target: { value: 'milestone-12' } })
    expect(within(amountLine).getByText('張宅・張太太 第 1 期')).toBeInTheDocument()
    fireEvent.click(within(amountLine).getByRole('button', { name: '確認收款 NT$ 50,000' }))

    expect(await within(amountLine).findByText('✓ 已記收款：張宅・張太太 第 1 期')).toBeInTheDocument()
    const paid = fetchMock.mock.calls.find(([url]) => url === '/api/payments/12/paid')
    expect(JSON.parse(String(paid?.[1]?.body))).toEqual({ paidAmount: 50000, paidOn: '2026-12-11', receiptNo: '', method: 'transfer', accountLast5: '' })
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/bank-statements/match')).toHaveLength(2)
  })

  it('matches again with the text behind the shown lines, not what was typed since', async () => {
    const other: BankStatementMatch = { ignoredLines: 0, lines: [{ ...firstMatch.lines[2], line: 3, amount: 88888, text: '2026/12/20 匯入 88,888' }] }
    const fetchMock = vi.fn((url: string, init?: RequestInit) => json(url === '/api/bank-statements/match' ? (JSON.parse(String(init?.body)).text === 'first' ? firstMatch : other) : {}))
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    const box = screen.getByLabelText('貼上網銀入帳明細')
    fireEvent.change(box, { target: { value: 'first' } })
    fireEvent.click(screen.getByRole('button', { name: '開始對帳' }))
    const line = await screen.findByLabelText('2026/12/11 NT$ 50,000')
    fireEvent.change(box, { target: { value: 'second' } })
    fireEvent.click(within(line).getByRole('button', { name: '確認收款 NT$ 50,000' }))
    await waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => url === '/api/bank-statements/match')).toHaveLength(2))
    expect(await screen.findByText(/✓ 已記收款/)).toBeInTheDocument()
    expect(JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body))).toEqual({ text: 'first' })
    expect(screen.queryByLabelText('2026/12/12 NT$ 88,888')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '開始對帳' }))
    expect(await screen.findByLabelText('2026/12/12 NT$ 88,888')).toBeInTheDocument()
    expect(screen.queryByText(/✓ 已記收款/)).toBeNull()
  })

  it('confirms a client-reported transfer through the transfer report path', async () => {
    const fetchMock = vi.fn((url: string) => json(url === '/api/bank-statements/match' ? firstMatch : {}))
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    fireEvent.change(screen.getByLabelText('貼上網銀入帳明細'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: '開始對帳' }))
    const tailLine = await screen.findByLabelText('2026/12/10 NT$ 30,000')
    fireEvent.click(within(tailLine).getByRole('button', { name: '確認收款 NT$ 30,000' }))
    expect(await within(tailLine).findByText(/已記收款/)).toBeInTheDocument()
    const recorded = fetchMock.mock.calls.find(([url]) => url === '/api/transfer-reports/5/record')
    expect(JSON.parse(String((recorded as unknown as [string, RequestInit])[1].body))).toMatchObject({ paidOn: '2026-12-10', accountLast5: '12345', method: 'transfer' })
  })

  it('explains when no deposit was found', async () => {
    vi.stubGlobal('fetch', vi.fn(() => json({ lines: [], ignoredLines: 0 })))
    renderPage()
    fireEvent.change(screen.getByLabelText('貼上網銀入帳明細'), { target: { value: 'nothing' } })
    fireEvent.click(screen.getByRole('button', { name: '開始對帳' }))
    expect(await screen.findByText(/沒有找到存入的金額/)).toBeInTheDocument()
    expect(screen.getByText('貼上的明細不會存起來。')).toBeInTheDocument()
  })

  it('suggests a partial payment with the remaining balance and records it through the payment path', async () => {
    const big: BankMatchCandidate = { ...older, amount: 100000 }
    const other: BankMatchCandidate = { ...newer, amount: 80000 }
    const partialMatch: BankStatementMatch = {
      ignoredLines: 0,
      lines: [{ line: 1, date: '2026-12-10', amount: 40000, tail: '12345', text: '2026/12/10 跨行轉入 40,000', confidence: 'partial', suggestion: big, nameMatch: false, alternatives: [other], recorded: null }],
    }
    const fetchMock = vi.fn((url: string) => json(url === '/api/bank-statements/match' ? partialMatch : {}))
    vi.stubGlobal('fetch', fetchMock)
    renderPage()

    fireEvent.change(screen.getByLabelText('貼上網銀入帳明細'), { target: { value: 'pasted text' } })
    fireEvent.click(screen.getByRole('button', { name: '開始對帳' }))

    const line = await screen.findByLabelText('2026/12/10 NT$ 40,000')
    expect(within(line).getByText('部分收款')).toBeInTheDocument()
    expect(within(line).getByText('記 NT$ 40,000，尚欠 NT$ 60,000')).toBeInTheDocument()
    expect(screen.getByText(/部分收款 1、找不到 0/)).toBeInTheDocument()
    fireEvent.change(within(line).getByLabelText('其他可能的待收款'), { target: { value: 'milestone-12' } })
    expect(within(line).getByText('記 NT$ 40,000，尚欠 NT$ 40,000')).toBeInTheDocument()
    fireEvent.change(within(line).getByLabelText('其他可能的待收款'), { target: { value: 'milestone-11' } })
    expect(fetchMock.mock.calls.every(([url]) => url === '/api/bank-statements/match')).toBe(true)

    fireEvent.click(within(line).getByRole('button', { name: '確認部分收款 NT$ 40,000' }))
    expect(await within(line).findByText('✓ 已記收款：林宅・林小姐 第 1 期')).toBeInTheDocument()
    const paid = fetchMock.mock.calls.find(([url]) => url === '/api/payments/11/paid')
    expect(JSON.parse(String((paid as unknown as [string, RequestInit])[1].body))).toEqual({ paidAmount: 40000, paidOn: '2026-12-10', receiptNo: '', method: 'transfer', accountLast5: '12345' })
  })
  it('requires choosing when several cases share the amount', async () => {
    const third: BankMatchCandidate = { ...older, id: 13, milestoneId: 13, caseId: 4, caseName: '王宅', clientName: '王先生' }
    const ambiguousMatch: BankStatementMatch = {
      ignoredLines: 0,
      lines: [{ line: 1, date: '2026-12-11', amount: 50000, tail: '', text: '2026/12/11 轉帳 50,000', confidence: 'ambiguous', suggestion: null, nameMatch: false, alternatives: [older, newer, third], recorded: null }],
    }
    const fetchMock = vi.fn((url: string) => json(url === '/api/bank-statements/match' ? ambiguousMatch : {}))
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    fireEvent.change(screen.getByLabelText('貼上網銀入帳明細'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: '開始對帳' }))

    const line = await screen.findByLabelText('2026/12/11 NT$ 50,000')
    expect(within(line).getByText('同金額多筆')).toBeInTheDocument()
    expect(screen.getByText(/同金額多筆 1/)).toBeInTheDocument()
    const select = within(line).getByLabelText('同金額有 3 筆，請選')
    expect(select).toHaveValue('')
    expect(within(line).queryByText(/建議對應/)).not.toBeInTheDocument()
    const confirm = within(line).getByRole('button', { name: '確認收款 NT$ 50,000' })
    expect(confirm).toBeDisabled()
    fireEvent.click(confirm)
    expect(fetchMock.mock.calls.every(([url]) => url === '/api/bank-statements/match')).toBe(true)

    fireEvent.change(select, { target: { value: 'milestone-12' } })
    expect(within(line).getByText('張宅・張太太 第 1 期')).toBeInTheDocument()
    expect(confirm).toBeEnabled()
    fireEvent.click(confirm)
    expect(await within(line).findByText('✓ 已記收款：張宅・張太太 第 1 期')).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/payments/12/paid')).toBe(true)
  })

  it('labels a suggestion whose client name is in the statement text', async () => {
    const namedMatch: BankStatementMatch = {
      ignoredLines: 0,
      lines: [{ line: 1, date: '2026-12-11', amount: 50000, tail: '', text: '2026/12/11 轉帳 50,000 張太太', confidence: 'amount', suggestion: newer, nameMatch: true, alternatives: [older], recorded: null }],
    }
    vi.stubGlobal('fetch', vi.fn((url: string) => json(url === '/api/bank-statements/match' ? namedMatch : {})))
    renderPage()
    fireEvent.change(screen.getByLabelText('貼上網銀入帳明細'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: '開始對帳' }))

    const line = await screen.findByLabelText('2026/12/11 NT$ 50,000')
    expect(within(line).getByText('姓名相符')).toBeInTheDocument()
    fireEvent.change(within(line).getByLabelText('金額相同的其他待收款'), { target: { value: 'milestone-11' } })
    expect(within(line).queryByText('姓名相符')).not.toBeInTheDocument()
  })

  it('skips an unrelated deposit for this session and can undo it', async () => {
    const fetchMock = vi.fn((url: string) => json(url === '/api/bank-statements/match' ? firstMatch : {}))
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    fireEvent.change(screen.getByLabelText('貼上網銀入帳明細'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: '開始對帳' }))

    const noneLine = await screen.findByLabelText('2026/12/12 NT$ 77,777')
    fireEvent.click(within(noneLine).getByRole('button', { name: '略過（非工程款）' }))
    expect(screen.queryByLabelText('2026/12/12 NT$ 77,777')).not.toBeInTheDocument()
    const skipped = screen.getByRole('region', { name: '已略過' })
    expect(within(skipped).getByText(/已略過 1 筆（非工程款）/)).toBeInTheDocument()
    expect(within(skipped).getByText(/12\/12/)).toBeInTheDocument()
    expect(fetchMock.mock.calls.every(([url]) => url === '/api/bank-statements/match')).toBe(true)

    fireEvent.click(within(skipped).getByRole('button', { name: '復原' }))
    expect(screen.getByLabelText('2026/12/12 NT$ 77,777')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '已略過' })).not.toBeInTheDocument()
    expect(within(screen.getByLabelText('2026/12/10 NT$ 30,000')).getByRole('button', { name: '略過（非工程款）' })).toBeInTheDocument()
  })
})
