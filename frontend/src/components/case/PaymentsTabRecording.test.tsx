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

function stubApi(current: () => PaymentMilestone[], write: (url: string, init: RequestInit) => Promise<Response>, suggested: unknown[] = []) {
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
  render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />, { wrapper: MemoryRouter })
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
})
