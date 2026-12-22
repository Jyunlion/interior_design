import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import CaseRefundLine from './CaseRefundLine.tsx'

describe('CaseRefundLine', () => {
  it('notes refunds already taken out of 已收', () => {
    render(<CaseRefundLine summary={{ refundedTotal: 109998 }} />)
    expect(screen.getByText('已收已扣掉退給業主的 NT$ 109,998')).toBeInTheDocument()
  })

  it('says nothing when no money went back to the client', () => {
    const { container } = render(<CaseRefundLine summary={{ refundedTotal: 0 }} />)
    expect(container).toBeEmptyDOMElement()
  })
})
