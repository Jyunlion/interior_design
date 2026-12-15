import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Payable } from '../api/types.ts'
import DuePayablesReminder from './DuePayablesReminder.tsx'

const base: Payable = { expenseId: 1, caseId: 1, caseName: '林宅', payee: '阿明', trade: '水電', amount: 20000, spentOn: '2026-12-01', paidOn: '', note: '', expectedPayOn: '2026-12-10' }

function stubDue(due: Payable[]) {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(due), { headers: { 'Content-Type': 'application/json' } }))))
}

describe('DuePayablesReminder', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('counts the unpaid items due by now and links to the payables', async () => {
    stubDue([base, { ...base, expenseId: 2, amount: 9000 }])
    render(
      <MemoryRouter>
        <DuePayablesReminder />
      </MemoryRouter>,
    )
    const text = await screen.findByText('2 筆該付款了（合計 NT$ 29,000）')
    expect(text.parentElement?.querySelector('a')).toHaveAttribute('href', '/money#payables')
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/api/payables/due'), expect.anything())
  })

  it('stays quiet when nothing is due', async () => {
    stubDue([])
    const { container } = render(
      <MemoryRouter>
        <DuePayablesReminder />
      </MemoryRouter>,
    )
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})
