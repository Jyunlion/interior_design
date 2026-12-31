import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import type { Case, PaymentMilestone } from '../../api/types.ts'
import { skipGate } from '../../lib/studioProfile.ts'
import PaymentsTab from './PaymentsTab.tsx'

const caseData = { id: 4, name: '王宅', clientName: '王小姐', summary: { contractTotal: 100000, paidTotal: 0 } } as Case
const unpaid = { id: 21, caseId: 4, position: 0, name: '簽約', kind: 'construction', amount: 100000, requestedAt: '2026-12-01T00:00:00Z', paidAt: null, paidAmount: 0, receiptNo: '', status: 'requested', shareToken: 'tok', adjustments: [], payments: [] } as unknown as PaymentMilestone
const partial = { ...unpaid, status: 'partial', paidAmount: 30000, payments: [{ id: 5, paidOn: '2026-12-03', amount: 30000, receiptNo: '', method: 'transfer' }] } as unknown as PaymentMilestone

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function stubApi(current: () => PaymentMilestone[], write: (url: string, init: RequestInit) => Promise<Response>, suggested: unknown[] = [], shown: Case = caseData) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method && init.method !== 'GET') {
        return write(url, init)
      }
      return Promise.resolve(jsonResponse(url.endsWith('/payments') ? { milestones: current(), suggested, designFees: [], advances: [], unbilledAdvances: [] } : []))
    }),
  )
  render(<PaymentsTab caseData={shown} onChanged={() => undefined} />, { wrapper: MemoryRouter })
}

async function openRecording() {
  await screen.findAllByText(/簽約/)
  const folded = screen.queryByRole('button', { name: /^簽約/, expanded: false })
  if (folded) {
    fireEvent.click(folded)
  }
  fireEvent.click(screen.getAllByRole('button', { name: /^記錄(後續)?收款$/ })[0])
  return screen.findByRole('group', { name: /收款$/ })
}

const amountIn = (form: HTMLElement) => within(form).getByLabelText('金額')
const confirmIn = (form: HTMLElement) => within(form).getByRole('button', { name: '確認收款' })

describe('PaymentsTab recording a payment', () => {
  beforeEach(() => skipGate('payment'))
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('records once however often the button is tapped while the request is slow', async () => {
    const answers: ((response: Response) => void)[] = []
    stubApi(() => [unpaid], () => new Promise((resolve) => answers.push(resolve)))
    const form = await openRecording()
    fireEvent.change(amountIn(form), { target: { value: '30000' } })

    fireEvent.click(confirmIn(form))
    fireEvent.click(confirmIn(form))
    await vi.waitFor(() => expect(confirmIn(form)).toBeDisabled())
    expect(within(form).getByRole('button', { name: '取消' })).toBeDisabled()
    fireEvent.click(confirmIn(form))

    expect(answers).toHaveLength(1)
    await act(async () => answers[0](jsonResponse({ error: 'internal', message: '系統發生錯誤' }, 500)))
    expect(confirmIn(form)).toBeEnabled()
    expect(within(form).getByRole('button', { name: '取消' })).toBeEnabled()
  })

  it('resends a payment with the same key after a lost answer, and starts a new one after it is saved or found saved', async () => {
    const keys: (string | null)[] = []
    const refusal = '剛才那次其實已經送出了'
    const answers = [() => Promise.reject(new TypeError('Failed to fetch')), () => Promise.resolve(jsonResponse({ error: 'already_sent', message: refusal }, 409)), () => Promise.resolve(jsonResponse(partial))]
    stubApi(
      () => [unpaid],
      (url, init) => {
        if (!url.endsWith('/paid')) {
          return Promise.resolve(jsonResponse({}))
        }
        keys.push(new Headers(init.headers).get('Idempotency-Key'))
        return answers[keys.length - 1]()
      },
    )
    const form = await openRecording()
    fireEvent.change(amountIn(form), { target: { value: '30000' } })
    fireEvent.click(confirmIn(form))
    await vi.waitFor(() => expect(keys).toHaveLength(1))
    await vi.waitFor(() => expect(confirmIn(form)).toBeEnabled())
    fireEvent.change(amountIn(form), { target: { value: '40000' } })
    fireEvent.click(confirmIn(form))
    expect(await within(form).findByText(refusal)).toBeInTheDocument()
    fireEvent.click(within(form).getByRole('button', { name: '取消' }))

    const again = await openRecording()
    fireEvent.click(confirmIn(again))
    await vi.waitFor(() => expect(keys).toHaveLength(3))
    expect(keys[0]).toBeTruthy()
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[0])
    await act(async () => undefined)
  })

  it('does not call a refunded reduction a gap between the installments and the contract', async () => {
    const reduced = { ...caseData, summary: { ...caseData.summary, contractTotal: 90000 } } as Case
    stubApi(() => [unpaid], () => Promise.resolve(jsonResponse({})), [], { ...reduced, summary: { ...reduced.summary, refundedTotal: 10000 } })
    await screen.findAllByText(/簽約/)

    expect(screen.queryByText(/與合約金額差/)).not.toBeInTheDocument()
  })

  it('fills in what is still owed after a recorded payment is deleted', async () => {
    let current = partial
    stubApi(
      () => [current],
      async () => {
        current = unpaid
        return jsonResponse(unpaid)
      },
    )
    await screen.findAllByText(/簽約/)
    const folded = screen.queryByRole('button', { name: /^簽約/, expanded: false })
    if (folded) {
      fireEvent.click(folded)
    }
    fireEvent.click(screen.getByRole('button', { name: /^修改 .* 這筆收款$/ }))
    fireEvent.click(await screen.findByRole('button', { name: /刪除這筆/ }))
    fireEvent.click(await screen.findByRole('button', { name: '確認刪除' }))
    await screen.findByRole('button', { name: '記錄收款' })

    expect(amountIn(await openRecording())).toHaveValue('100000')
  })

  it('fills in the day the form is opened, not the day the page was opened', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-10T15:50:00Z') })
    stubApi(() => [unpaid], async () => jsonResponse(unpaid))
    await screen.findAllByText(/簽約/)
    vi.setSystemTime(new Date('2026-12-10T16:10:00Z'))

    expect(within(await openRecording()).getByLabelText('收款日')).toHaveValue('2026-12-11')
  })
})

describe('PaymentsTab saving installments', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('keeps what is typed while the installments are being saved', async () => {
    const planned = { ...unpaid, requestedAt: null, status: 'pending', shareToken: '' } as PaymentMilestone
    let finish: (response: Response) => void = () => undefined
    stubApi(() => [], () => new Promise((resolve) => (finish = resolve)), [{ name: '簽約', amount: 100000 }])
    fireEvent.change(await screen.findByLabelText('第 1 期名稱'), { target: { value: '訂金' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存節點' }))
    await screen.findByRole('button', { name: '處理中…' })
    fireEvent.change(screen.getByLabelText('第 1 期名稱'), { target: { value: '簽約訂金' } })

    await act(async () => finish(jsonResponse({ milestones: [{ ...planned, name: '訂金' }], suggested: [], designFees: [], advances: [], unbilledAdvances: [] })))

    expect(screen.getByLabelText('第 1 期名稱')).toHaveValue('簽約訂金')
    expect(screen.queryByText('✓ 已儲存付款分期')).toBeNull()
    expect(screen.getByText('儲存的同時內容又改了，剛改的還沒存，請再按一次')).toBeInTheDocument()
  })
})
