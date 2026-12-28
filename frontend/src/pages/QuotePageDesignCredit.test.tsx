import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Quote } from '../api/types.ts'
import { serveEmptyLists } from '../test/emptyLists.ts'
import QuotePage from './QuotePage.tsx'

const quote: Quote = {
  id: 4, caseId: 7, version: 1, status: 'draft', subtotal: 500000, discount: 0, taxRate: 5, tax: 25000, total: 525000,
  items: [{ trade: '木作', name: '系統櫃', unit: '組', quantityMilli: 1000, unitPrice: 500000, brandModel: '', note: '', amount: 500000 }],
  sentAt: null, confirmedAt: null, confirmedBy: '', shareToken: '', createdAt: '2026-12-10T02:00:00Z', terms: '', signed: false, validUntil: '', expired: false,
  signedDesignFee: { agreementId: 3, version: 1, total: 105000, unpaid: 73500, credit: 50000 },
}

const credited: Quote = { ...quote, designCredit: 50000, designCreditApplied: true, tax: 22500, total: 472500 }

type Put = { applyDesignCredit: boolean }

const puts: Put[] = []
const posts: string[] = []

function serve(current: Quote, saved: Quote = credited) {
  let latest = current
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (init?.method === 'PUT') {
      puts.push(JSON.parse(String(init.body)) as Put)
      latest = saved
    }
    if (init?.method === 'POST') {
      posts.push(url)
      latest = { ...latest, status: 'sent', shareToken: 'tok' }
    }
    const answers: [boolean, unknown][] = [
      [url.includes('/quotes/'), latest],
      [url.endsWith('/payments'), { milestones: [{ id: 1, name: '簽約', amount: 1, status: 'pending' }], designFees: [], advances: [], suggested: [] }],
      [url.endsWith('/cases/7'), { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 }],
      [url.endsWith('/studio'), { name: '木與光設計', phone: '0912345678', bankAccount: '123' }],
    ]
    return new Response(JSON.stringify(answers.find(([matches]) => matches)?.[1] ?? []), { status: 200 })
  }))
  serveEmptyLists()
}

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/quotes/4']}>
      <Routes>
        <Route path="/quotes/:quoteId" element={<QuotePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

const card = () => screen.findByRole('region', { name: '設計費折抵' })
const sends = () => posts.filter((url) => url.endsWith('/send'))

describe('QuotePage design credit', () => {
  beforeEach(() => {
    puts.length = 0
    posts.length = 0
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('applies the agreed credit in one tap, before tax, and saves it', async () => {
    serve(quote)
    renderPage()
    const section = await card()
    expect(section).toHaveTextContent('可折抵設計費 NT$ 50,000')
    expect(section).toHaveTextContent('設計費還有 NT$ 73,500 沒收')
    fireEvent.click(within(section).getByRole('button', { name: '折抵' }))
    expect(section).toHaveTextContent('設計費折抵 −NT$ 50,000')
    expect(screen.getByText('總計（含稅）').textContent).toContain('NT$ 472,500')
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(puts).toHaveLength(1))
    expect(puts[0].applyDesignCredit).toBe(true)
  })

  it('warns when the discount repeats the credit and when the quote is too small', async () => {
    serve(credited)
    renderPage()
    const section = await card()
    const discount = screen.getByLabelText(/優惠折讓/)
    fireEvent.change(discount, { target: { value: '50000' } })
    expect(section).toHaveTextContent('優惠折讓也填了 NT$ 50,000，確認設計費沒有折兩次。')
    fireEvent.change(discount, { target: { value: '480000' } })
    expect(section).toHaveTextContent('報價不夠折，這版只折 NT$ 20,000')
  })

  it('reminds once before sending a quote that forgot the credit', async () => {
    serve(quote)
    renderPage()
    await card()
    fireEvent.click(screen.getByRole('button', { name: '送給業主確認' }))
    const reminder = await screen.findByText(/這份報價還沒折抵。照樣傳的話/)
    expect(sends()).toHaveLength(0)
    fireEvent.click(within(reminder.closest('[role=alert]') as HTMLElement).getByRole('button', { name: '照樣傳' }))
    await waitFor(() => expect(sends()).toHaveLength(1))
  })

  it('updates a draft saved under the old agreement and stops when the terms changed meanwhile', async () => {
    const replaced = { ...credited, signedDesignFee: { agreementId: 5, version: 2, total: 105000, unpaid: 0, credit: 20000 } }
    serve(replaced, { ...replaced, designCredit: 10000, signedDesignFee: { ...replaced.signedDesignFee, version: 3, credit: 10000 }, tax: 24500, total: 514500 })
    renderPage()
    expect(await card()).toHaveTextContent('折抵從 NT$ 50,000 變成 NT$ 20,000')
    fireEvent.click(screen.getByRole('button', { name: '送給業主確認' }))
    expect(await screen.findByText(/折抵和總計已照新約定更新/)).toBeInTheDocument()
    expect(sends()).toHaveLength(0)
  })

  it('tells the designer when the client can no longer sign the sent quote', async () => {
    serve({ ...credited, status: 'sent', shareToken: 'tok', designCreditOutdated: true, signedDesignFee: { agreementId: 5, version: 2, total: 105000, unpaid: 0, credit: 20000 } })
    renderPage()
    const notice = await screen.findByText(/業主簽了新版設計委託單，折抵改為 NT\$ 20,000/)
    expect(within(notice.parentElement as HTMLElement).getByRole('button', { name: '改成第 2 版' })).toBeEnabled()
    expect(screen.getAllByRole('button', { name: '改成第 2 版' })).toHaveLength(1)
    expect(screen.queryByRole('link', { name: '傳到 LINE' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '改成第 2 版' }))
    await waitFor(() => expect(posts).toEqual(['/api/quotes/4/next-version']))
  })

  it('explains why the total went up when the new agreement drops the credit', async () => {
    serve({ ...credited, signedDesignFee: { agreementId: 5, version: 2, total: 105000, unpaid: 0, credit: 0 } })
    renderPage()
    expect(await screen.findByText(/第 2 版已沒有折抵，原本的 NT\$ 50,000 拿掉了/)).toBeInTheDocument()
    expect(screen.getByText('總計（含稅）').textContent).toContain('NT$ 525,000')
    expect(screen.getByRole('button', { name: '儲存' })).toBeEnabled()
  })

  it('shows nothing about a credit when the agreement has none', async () => {
    serve({ ...quote, signedDesignFee: { agreementId: 3, version: 1, total: 105000, unpaid: 0, credit: 0 } })
    renderPage()
    await screen.findByLabelText(/優惠折讓/)
    expect(screen.queryByText(/折抵/)).toBeNull()
  })
})
