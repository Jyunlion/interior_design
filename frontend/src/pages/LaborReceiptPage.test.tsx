import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LaborReceipt, LaborReceiptChoice, LaborReceiptDesk, Studio } from '../api/types.ts'
import LaborReceiptPage from './LaborReceiptPage.tsx'

const studio = { name: '小林設計', phone: '0912-345-678', taxId: '12345678', address: '' } as Studio
const choice: LaborReceiptChoice = { expenseId: 1, caseId: 1, caseName: '林宅', trade: '水電', note: '二期', amount: 30000, advance: false, laborReceipt: null }
const second: LaborReceiptChoice = { ...choice, expenseId: 2, caseName: '王宅', note: '', amount: 6000 }
const draft: LaborReceiptDesk = { studio, name: '陳大明', paidOn: '2026-11-25', choices: [choice, second], receipt: null }
const receipt: LaborReceipt = {
  id: 9, name: '陳大明', paidOn: '2026-11-25', total: 36000, withholding: null, supplement: null, returnedAt: null, changed: false,
  lines: [{ expenseId: 1, amount: 30000, work: '林宅・水電・二期' }, { expenseId: 2, amount: 6000, work: '王宅・水電' }],
}
const mark = { id: 9, returned: false }
const saved: LaborReceiptDesk = { ...draft, choices: [{ ...choice, laborReceipt: mark }, { ...second, laborReceipt: mark }], receipt }

type Call = { method: string; path: string; body: unknown }

function serve(answer: (call: Call) => unknown): Call[] {
  const calls: Call[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const call = { method: init?.method ?? 'GET', path: String(input).replace('/api', ''), body: init?.body ? JSON.parse(String(init.body)) : undefined }
    calls.push(call)
    return Promise.resolve(new Response(call.method === 'DELETE' ? null : JSON.stringify(answer(call)), { status: call.method === 'DELETE' ? 204 : 200, headers: { 'Content-Type': 'application/json' } }))
  }))
  return calls
}

function Place() {
  const { pathname, search } = useLocation()
  return <p data-testid="place">{pathname + search}</p>
}

function open(path: string, state?: object) {
  render(
    <MemoryRouter initialEntries={[{ pathname: path.split('?')[0], search: path.includes('?') ? `?${path.split('?')[1]}` : '', state }]}>
      <Routes>
        <Route path="/money/labor-receipts/:receiptId" element={<LaborReceiptPage />} />
        <Route path="*" element={null} />
      </Routes>
      <Place />
    </MemoryRouter>,
  )
}

const paper = () => within(screen.getByRole('article', { name: '勞務報酬單' }))

describe('LaborReceiptPage', () => {
  const print = vi.fn()

  beforeEach(() => vi.stubGlobal('print', print))
  afterEach(() => {
    print.mockReset()
    vi.unstubAllGlobals()
  })

  it('warns when only the name says the payments belong to one person', async () => {
    serve(() => ({ ...draft, name: '陳師傅', nameOnly: true }))
    open('/money/labor-receipts/new?expense=1')
    expect(await screen.findByText('陳師傅不在通訊錄，這幾筆只看名字算成同一位。不是同一位就取消勾選，另外開一張。')).toBeInTheDocument()
  })

  it('puts the whole payment on one sheet, leaves the deductions blank and prints once it is saved', async () => {
    const calls = serve(({ method, path }) => (method === 'POST' || path.endsWith('/9') ? saved : draft))
    open('/money/labor-receipts/new?expense=1')
    expect(await screen.findByRole('heading', { name: '開勞務報酬單' })).toBeInTheDocument()
    expect(paper().getByText('林宅・水電・二期')).toBeInTheDocument()
    expect(paper().getByText('新臺幣參萬陸仟元整')).toBeInTheDocument()
    expect(paper().getAllByRole('img', { name: '空白手寫' })).toHaveLength(6)
    expect(screen.getByText('2 萬以上可能要扣繳或補充保險費，請問記帳士。')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '開單並列印 NT$ 36,000' }))
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1))
    expect(calls.find(({ method }) => method === 'POST')).toEqual({
      method: 'POST',
      path: '/labor-receipts',
      body: { name: '陳大明', lines: receipt.lines, withholding: null, supplement: null },
    })
    expect(screen.getByTestId('place')).toHaveTextContent('/money/labor-receipts/9')
    expect(screen.getByText('等師傅簽回')).toBeInTheDocument()
  })

  it('works out the net amount, leaves out an unticked payment and refuses deductions above the total', async () => {
    const calls = serve(() => draft)
    open('/money/labor-receipts/new?expense=1')
    fireEvent.click(await screen.findByRole('checkbox', { name: /^王宅・水電/ }))
    fireEvent.change(screen.getByLabelText('扣繳稅額'), { target: { value: '3萬' } })
    fireEvent.change(screen.getByLabelText('補充保險費'), { target: { value: '633' } })
    fireEvent.click(screen.getByRole('button', { name: '開單並列印 NT$ 30,000' }))
    expect(await screen.findByText('兩個加起來超過這張的金額了')).toBeInTheDocument()
    expect(calls.some(({ method }) => method === 'POST')).toBe(false)
    fireEvent.change(screen.getByLabelText('扣繳稅額'), { target: { value: '3000' } })
    expect(paper().getByRole('row', { name: '實付金額 NT$ 26,367' })).toBeInTheDocument()
  })

  it('cannot put a payment on a second receipt, and opens the receipt when the payment already has one', async () => {
    serve(({ path }) => (path.endsWith('/9') ? saved : { ...draft, choices: [{ ...choice, laborReceipt: mark }, second] }))
    open('/money/labor-receipts/new?expense=2')
    expect(await screen.findByRole('checkbox', { name: /^林宅・水電開過單了/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: '開單並列印 NT$ 6,000' })).toBeInTheDocument()
    open('/money/labor-receipts/new?expense=1')
    expect(await screen.findByText('等師傅簽回')).toBeInTheDocument()
    expect(print).not.toHaveBeenCalled()
  })

  it('marks the signed paper as returned and takes that back', async () => {
    const calls = serve(({ path }) => (path.endsWith('/returned') ? { ...saved, receipt: { ...receipt, returnedAt: '2026-12-20T02:00:00Z' } } : saved))
    open('/money/labor-receipts/9')
    fireEvent.click(await screen.findByRole('button', { name: '簽回了' }))
    expect(await screen.findByText(/^✓ .*12\/20 簽回$/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '改內容' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '復原簽回' }))
    expect(await screen.findByText('等師傅簽回')).toBeInTheDocument()
    expect(calls.map(({ path }) => path)).toEqual(['/labor-receipts/9', '/labor-receipts/9/returned', '/labor-receipts/9/waiting'])
  })

  it('says when the payment changed later and rewrites the receipt from what was paid', async () => {
    const calls = serve(({ method }) => (method === 'PUT' ? saved : { ...saved, choices: [{ ...choice, amount: 31000, laborReceipt: mark }], receipt: { ...receipt, changed: true } }))
    open('/money/labor-receipts/9')
    expect(await screen.findByText('這筆付款後來改過，和這張寫的不一樣。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '照現在的付款改' }))
    fireEvent.click(screen.getByRole('button', { name: '都沒扣' }))
    fireEvent.click(screen.getByRole('button', { name: '存好並列印 NT$ 31,000' }))
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1))
    expect(calls.at(-1)).toEqual({ method: 'PUT', path: '/labor-receipts/9', body: { name: '陳大明', lines: [{ expenseId: 1, amount: 31000, work: '林宅・水電・二期' }], withholding: 0, supplement: 0 } })
  })

  it('asks before deleting and goes back to where it was opened from', async () => {
    const calls = serve(() => saved)
    open('/money/labor-receipts/9', { from: '/cases/1?tab=expenses' })
    fireEvent.click(await screen.findByRole('button', { name: '刪除這張' }))
    expect(calls).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    await waitFor(() => expect(screen.getByTestId('place')).toHaveTextContent('/cases/1?tab=expenses'))
  })

  it('keeps names, amounts and work out of the browser storage', async () => {
    const local = vi.spyOn(Storage.prototype, 'setItem')
    serve(() => draft)
    open('/money/labor-receipts/new?expense=1')
    fireEvent.change(await screen.findByLabelText(/^師傅的姓名/), { target: { value: '陳小明' } })
    expect(paper().getByText('陳小明')).toBeInTheDocument()
    expect(local).not.toHaveBeenCalled()
    local.mockRestore()
  })
})
