import { fireEvent, render, screen, within } from '@testing-library/react'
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
    { line: 2, date: '2026-12-10', amount: 30000, tail: '12345', text: '2026/12/10 跨行轉入 30,000', confidence: 'amount_tail', suggestion: report, alternatives: [] },
    { line: 3, date: '2026-12-11', amount: 50000, tail: '', text: '2026/12/11 轉帳 50,000', confidence: 'amount', suggestion: older, alternatives: [newer] },
    { line: 4, date: '2026-12-12', amount: 77777, tail: '', text: '2026/12/12 匯入 77,777', confidence: 'none', suggestion: null, alternatives: [] },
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

  it('suggests a match per deposit and records only the one the designer taps', async () => {
    const afterConfirm: BankStatementMatch = { ...firstMatch, lines: firstMatch.lines.map((l) => (l.line === 3 ? { ...l, confidence: 'recorded', suggestion: null, alternatives: [] } : l)) }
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

    expect(await screen.findByText(/找到 3 筆存入：金額＋末五碼 1、只有金額 1、部分收款 0、找不到 1、已記錄 0；略過 1 行/)).toBeInTheDocument()
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ text: 'pasted text' })
    const tailLine = screen.getByLabelText('2026/12/10 NT$ 30,000')
    expect(within(tailLine).getByText('金額＋末五碼')).toBeInTheDocument()
    expect(within(tailLine).getByText(/陳先生回報匯款，末五碼 12345/)).toBeInTheDocument()
    const noneLine = screen.getByLabelText('2026/12/12 NT$ 77,777')
    expect(within(noneLine).getByText('找不到')).toBeInTheDocument()
    expect(within(noneLine).queryByRole('button')).not.toBeInTheDocument()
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
    expect(screen.getByText(/貼上的明細只用來比對，不會存起來/)).toBeInTheDocument()
  })

  it('suggests a partial payment with the remaining balance and records it through the payment path', async () => {
    const big: BankMatchCandidate = { ...older, amount: 100000 }
    const other: BankMatchCandidate = { ...newer, amount: 80000 }
    const partialMatch: BankStatementMatch = {
      ignoredLines: 0,
      lines: [{ line: 1, date: '2026-12-10', amount: 40000, tail: '12345', text: '2026/12/10 跨行轉入 40,000', confidence: 'partial', suggestion: big, alternatives: [other] }],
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
})
