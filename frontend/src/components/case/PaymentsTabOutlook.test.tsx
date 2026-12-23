import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Case, PaymentMilestone, PaymentOutlook } from '../../api/types.ts'
import PaymentsTab from './PaymentsTab.tsx'

const caseData = { id: 4, name: '王宅', clientName: '王小姐', summary: { contractTotal: 100000, confirmedQuoteTotal: 100000, paidTotal: 0 } } as Case

function milestone(id: number, name: string): PaymentMilestone {
  return { id, caseId: 4, position: id, name, amount: 50000, requestedAt: null, paidAt: null, paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [], kind: 'construction' } as unknown as PaymentMilestone
}

function stubPayments(outlook: PaymentOutlook) {
  const saved: unknown[] = []
  let current = outlook
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (init?.method === 'PUT' && url.endsWith('/cases/4/payment-outlook')) {
      const body = JSON.parse(String(init.body)) as { hidden: boolean }
      saved.push(body)
      current = { ...current, hidden: body.hidden }
    }
    const payments = { milestones: [milestone(1, '木作完工'), milestone(2, '驗收')], suggested: [], designFees: [], advances: [], unbilledAdvances: [], outlook: current }
    return Promise.resolve(new Response(JSON.stringify(/payments$|payment-outlook$/.test(url) ? payments : []), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  }))
  return saved
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T02:00:00Z') })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('shows the client estimate beside each period and lets the designer hide it', async () => {
  const saved = stubPayments({ hidden: false, estimates: { 1: '2027-01-21' } })
  render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />, { wrapper: MemoryRouter })

  expect(await screen.findByText('大約 1 月下旬請款')).toBeInTheDocument()
  expect(screen.getAllByText(/大約 .*旬請款/)).toHaveLength(1)
  const toggle = screen.getByRole('checkbox', { name: '讓業主看到「大約什麼時候請款」' })
  expect(toggle).toBeChecked()
  fireEvent.click(toggle)
  await waitFor(() => expect(toggle).not.toBeChecked())
  await waitFor(() => expect(toggle).toBeEnabled())
  expect(screen.getByText('大約 1 月下旬請款')).toBeInTheDocument()
  fireEvent.click(toggle)
  await waitFor(() => expect(toggle).toBeChecked())
  expect(saved).toEqual([{ hidden: true }, { hidden: false }])
})

it('offers no switch while nothing can be estimated', async () => {
  stubPayments({ hidden: false, estimates: {} })
  render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />, { wrapper: MemoryRouter })
  expect(await screen.findByText(/木作完工/, { selector: '.group__title' })).toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: /大約什麼時候請款/ })).not.toBeInTheDocument()
})
