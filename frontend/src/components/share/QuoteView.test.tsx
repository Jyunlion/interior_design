import { fireEvent, render, screen, within } from '@testing-library/react'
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
    expect(screen.getByRole('button', { name: '簽名前先問設計師' })).toBeInTheDocument()
  })

  it('puts the way to ask for a new date in the box that says the quote expired', () => {
    renderQuote(undefined, { validUntil: '2026-12-27', expired: true })
    const box = screen.getByText('報價有效至 2026/12/27，已經過期，更新後才能簽').parentElement!
    expect(screen.queryByRole('button', { name: '簽名前先問設計師' })).toBeNull()
    fireEvent.click(within(box).getByRole('button', { name: '請設計師更新報價' }))
    expect(screen.getByLabelText('想問什麼')).toHaveValue('這份報價過期了，請幫我更新。')
    expect(screen.getByRole('button', { name: '送給設計師' })).toBeInTheDocument()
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

describe('QuoteView of a quote changed before signing', () => {
  const diff = { previousVersion: 1, added: [], removed: [], changed: [], discountBefore: 0, discountAfter: 2000, totalBefore: 32000, totalAfter: 30000, totalDelta: -2000 }

  function renderRevision(revision: ShareView['quoteRevision'], change: Partial<Quote> = {}) {
    render(
      <MemoryRouter>
        <QuoteView token="tok" quote={{ ...quote, status: 'superseded', ...change }} revision={revision} questions={{ canAsk: !revision?.latestVersion, items: [] }} onUpdated={() => undefined} />
      </MemoryRouter>,
    )
  }

  it('keeps the old version readable but not signable while the designer edits', () => {
    renderRevision({})
    expect(screen.getByText('修改中')).toBeInTheDocument()
    expect(screen.getByText(/先不用簽/)).toHaveTextContent('從這個連結就能看到第 2 版')
    expect(screen.getByText('天花板')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '簽名前先問設計師' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '我確認這份報價' })).toBeNull()
  })

  it('leads the old link to the newest version', () => {
    renderRevision({ latestVersion: 3, latestToken: 'new' })
    expect(screen.getByText('已換新版')).toBeInTheDocument()
    expect(screen.getByText('這是舊版，設計師已傳第 3 版，請看新版再簽。')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '看第 3 版' })).toHaveAttribute('href', '/s/new')
    expect(screen.queryByRole('button', { name: '我確認這份報價' })).toBeNull()
  })

  it('says the newer version is already signed', () => {
    renderRevision({ latestVersion: 2, latestSigned: true, latestToken: 'new' })
    expect(screen.getByText('這是舊版，您已確認第 2 版。')).toBeInTheDocument()
  })

  it.each([['sent', true], ['confirmed', false]] as const)('shows the changes of a %s version open: %s', (status, open) => {
    renderRevision(undefined, { status, version: 2, versionDiff: diff })
    expect(screen.getByText('和上一版比較（第 1 版）').closest('details')?.open).toBe(open)
    expect(screen.getByText('優惠折讓').closest('p')).toHaveTextContent('−NT$ 2,000NT$ 0 → NT$ 2,000')
  })
})

describe('QuoteView as a book', () => {
  const masthead = { caseName: '林宅', address: '台北市大安區', period: '', studioName: '木與光設計' }

  function renderBook(photo: boolean, change: Partial<Quote> = {}) {
    const { container } = render(
      <MemoryRouter>
        <QuoteView token="tok" quote={{ ...quote, ...change }} masthead={masthead} book={photo ? { photo: { id: 9, state: 'scheme', scheme: '留白' } as never } : {}} onUpdated={() => undefined} />
      </MemoryRouter>,
    )
    return container.querySelector('.quote-cover')
  }

  it('opens with the home when there is a photo', () => {
    const cover = renderBook(true)
    expect(screen.getByRole('heading', { level: 1, name: '林宅' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /看大圖/ })).toBeInTheDocument()
    expect(cover).not.toHaveClass('quote-cover--cloth')
    fireEvent.error(cover!.querySelector('img')!)
    expect(cover).toHaveClass('quote-cover--cloth')
    expect(cover!.querySelector('img')).toBeNull()
  })

  it('has a cover without an empty frame when there is none', () => {
    const cover = renderBook(false)
    expect(cover).toHaveClass('quote-cover--cloth')
    expect(cover!.querySelector('img')).toBeNull()
  })

  it('leads to the signature only while it can be signed', () => {
    renderBook(false)
    fireEvent.click(screen.getByRole('button', { name: '看完了，去簽名' }))
    expect(screen.getByRole('heading', { name: '確認簽名' })).toHaveFocus()
  })

  it.each([{ expired: true, validUntil: '2026-12-01' }, { status: 'confirmed' as const, confirmedBy: '林小姐' }, { designCreditOutdated: true }])('offers no signature for %o', (change) => {
    renderBook(false, change)
    expect(screen.queryByRole('button', { name: '看完了，去簽名' })).toBeNull()
    expect(screen.queryByText('您的簽名')).toBeNull()
  })
})
