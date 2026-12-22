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

function renderQuote(designFee?: ShareView['separateDesignFee'], change: Partial<Quote> = {}) {
  render(
    <MemoryRouter>
      <QuoteView token="tok" quote={{ ...quote, ...change }} designFee={designFee} questions={{ canAsk: true, items: [] }} onUpdated={() => undefined} />
    </MemoryRouter>,
  )
}

describe('QuoteView', () => {
  it('shows the earlier estimate neutrally, with its tax basis and a link', () => {
    const prior = { total: { low: 745500, high: 997500 }, taxRate: 5, token: 'est' }
    const view = (taxRate: number) => (
      <MemoryRouter>
        <QuoteView token="tok" quote={{ ...quote, taxRate }} priorEstimate={prior} onUpdated={() => undefined} />
      </MemoryRouter>
    )
    const { rerender } = render(view(5))
    expect(screen.getByText(/先前傳給您的概算是/)).toHaveTextContent('先前傳給您的概算是 NT$ 745,500～997,500（含稅），金額以這份報價為準。')
    expect(screen.getByRole('link', { name: '看當時的概算' })).toHaveAttribute('href', '/s/est')
    rerender(view(0))
    expect(screen.getByText(/先前傳給您的概算是/)).toHaveTextContent('（含稅，這份報價未稅）')
  })

  it('says a separately signed design fee is not included', () => {
    renderQuote({ version: 1, total: 99750 })
    expect(screen.getByText(/設計費已另外簽設計委託單/)).toHaveTextContent('設計費已另外簽設計委託單（NT$ 99,750），不包含在這份報價裡。')
  })

  it('says nothing about a design fee when none was signed, and offers to ask first', () => {
    renderQuote()
    expect(screen.queryByText(/設計費/)).toBeNull()
    expect(screen.getByRole('button', { name: '先問設計師' })).toBeInTheDocument()
  })

  it('lists the design credit on its own line and says the unpaid fee is still due', () => {
    renderQuote({ version: 1, total: 20000, credit: 10000, unpaid: 6000 }, { discount: 1000, designCredit: 10000, designCreditApplied: true, total: 19000 })
    expect(screen.getByRole('row', { name: '小計 NT$ 30,000' })).toBeInTheDocument()
    expect(screen.getByRole('row', { name: '優惠折讓 -NT$ 1,000' })).toBeInTheDocument()
    expect(screen.getByRole('row', { name: '設計費折抵 -NT$ 10,000' })).toBeInTheDocument()
    expect(screen.getByText(/還沒付的設計費/)).toHaveTextContent('還沒付的設計費 NT$ 6,000 仍照委託單各期付款。')
    expect(screen.getByRole('button', { name: '我確認這份報價' })).toBeInTheDocument()
  })

  it('tells the client when the agreed credit is missing', () => {
    renderQuote({ version: 1, total: 20000, credit: 10000 })
    expect(screen.getByText(/這份報價還沒折抵/)).toHaveTextContent('委託單約定可折抵設計費 NT$ 10,000')
  })

  it('stops signing when a new agreement changed the credit', () => {
    renderQuote({ version: 2, total: 20000, credit: 5000 }, { designCredit: 10000, designCreditApplied: true, designCreditOutdated: true, total: 20000 })
    expect(screen.getByText(/請等設計師更新報價後再簽/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '我確認這份報價' })).toBeNull()
  })
})
