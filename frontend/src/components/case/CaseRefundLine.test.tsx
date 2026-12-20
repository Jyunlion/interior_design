import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import CaseRefundLine from './CaseRefundLine.tsx'

function renderLine(summary: { refundedTotal?: number; overpaymentDue?: number }, showRefunded = true) {
  return render(
    <MemoryRouter>
      <CaseRefundLine caseId={7} summary={summary} showRefunded={showRefunded} />
    </MemoryRouter>,
  )
}

describe('CaseRefundLine', () => {
  it('shows the overpayment owed with a link to record the refund', () => {
    renderLine({ overpaymentDue: 109998 })
    expect(screen.getByRole('status')).toHaveTextContent(/^溢收 NT\$ 109,998 待退記錄退款$/)
    expect(screen.getByRole('link', { name: '記錄退款' })).toHaveAttribute('href', '/cases/7/settlement#client-refunds')
    expect(screen.queryByText(/^已收已扣掉/)).toBeNull()
  })

  it('notes refunds already taken out of 已收 once everything is refunded', () => {
    renderLine({ refundedTotal: 109998, overpaymentDue: 0 })
    expect(screen.getByText('已收已扣掉退給業主的 NT$ 109,998')).toBeInTheDocument()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('hides the refund note where no 已收 tape is shown', () => {
    const { container } = renderLine({ refundedTotal: 5000 }, false)
    expect(container).toBeEmptyDOMElement()
  })
})
