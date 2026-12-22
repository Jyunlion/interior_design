import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Quote, ShareView } from '../../api/types.ts'
import QuoteView from './QuoteView.tsx'

const quote: Quote = {
  id: 4, caseId: 7, version: 1, status: 'sent', subtotal: 30000, discount: 0, total: 30000,
  items: [{ trade: '木作', name: '天花板', unit: '坪', quantityMilli: 10000, unitPrice: 3000, brandModel: '', note: '', amount: 30000 }],
  sentAt: '2026-12-10T02:00:00Z', confirmedAt: null, confirmedBy: '', shareToken: '', createdAt: '2026-12-10T02:00:00Z', terms: '', signed: false, validUntil: '', expired: false,
}

function renderQuote(designFee?: ShareView['separateDesignFee']) {
  render(
    <MemoryRouter>
      <QuoteView token="tok" quote={quote} designFee={designFee} questions={{ canAsk: true, items: [] }} onUpdated={() => undefined} />
    </MemoryRouter>,
  )
}

describe('QuoteView', () => {
  it('says a separately signed design fee is not included', () => {
    renderQuote({ version: 1, total: 99750 })
    expect(screen.getByText(/設計費已另外簽設計委託單/)).toHaveTextContent('設計費已另外簽設計委託單（NT$ 99,750），不包含在這份報價裡。')
  })

  it('says nothing about a design fee when none was signed, and offers to ask first', () => {
    renderQuote()
    expect(screen.queryByText(/設計費/)).toBeNull()
    expect(screen.getByRole('button', { name: '先問設計師' })).toBeInTheDocument()
  })
})
