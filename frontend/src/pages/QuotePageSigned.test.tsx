import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import QuotePage from './QuotePage.tsx'

const line = { unit: '式', quantityMilli: 1000, brandModel: '', note: '', space: '' }
const signed = {
  id: 5, caseId: 7, version: 1, status: 'confirmed', total: 100000, discount: 0, taxRate: 0, tax: 0,
  sentAt: '2026-12-10T02:00:00Z', confirmedAt: '2026-12-11T02:00:00Z', confirmedBy: '林小安', shareToken: 'tok', createdAt: '2026-12-10T02:00:00Z', terms: '', signed: true, validUntil: '', expired: false,
  items: [
    { ...line, trade: '水電', name: '全室配電', unitPrice: 75000, amount: 75000, unitCost: 51234 },
    { ...line, trade: '木作', name: '平釘天花板', unitPrice: 25000, amount: 25000, unitCost: 18765 },
  ],
}

function open(quote: object) {
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => {
    const url = String(input)
    const body = url.endsWith('/quotes/5') ? quote : url.endsWith('/cases/7') ? { id: 7, name: '王宅', clientName: '' } : url.endsWith('/estimates') ? { estimates: [] } : []
    return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
  }))
  render(
    <MemoryRouter initialEntries={['/quotes/5']}>
      <Routes>
        <Route path="/quotes/:quoteId" element={<QuotePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

const row = (name: string) => screen.getByText(name).closest('tr')

describe('QuotePage on paper', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  async function print(quote: object) {
    open(quote)
    await screen.findByRole('heading', { name: '第 1 版報價' })
    act(() => void window.dispatchEvent(new Event('beforeprint')))
    return screen.getByRole('article')
  }

  it('prints a draft as a document with every item and the total, and no buttons or costs', async () => {
    const paper = await print({ ...signed, status: 'draft', signed: false, confirmedBy: '', confirmedAt: null, shareToken: '', discount: 5000, taxRate: 5, tax: 4750, total: 99750, terms: '保固一年', exclusions: ['窗簾'] })
    expect(paper).toHaveTextContent('第 1 版報價・草稿')
    for (const text of ['全室配電', '平釘天花板', '窗簾', '保固一年', '優惠折讓', '營業稅 5%']) {
      expect(paper).toHaveTextContent(text)
    }
    expect(within(paper).getAllByRole('row').at(-1)).toHaveTextContent(/計.*NT\$ 99,750/)
    expect(paper).not.toHaveTextContent(/成本|毛利|51,234|18,765/)
    expect(within(paper).queryByRole('button')).toBeNull()
    expect(within(paper).queryByRole('textbox')).toBeNull()
    act(() => void window.dispatchEvent(new Event('afterprint')))
    expect(screen.queryByRole('article')).toBeNull()
  })

  it('prints who signed and the signature', async () => {
    const paper = await print(signed)
    expect(paper).toHaveTextContent('林小安 於')
    expect(within(paper).getByRole('img', { name: '林小安 的簽名' })).toBeInTheDocument()
  })
})

describe('QuotePage of a signed quote', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the share of each trade first and lists the items of the trade that is tapped', async () => {
    open(signed)
    const wiring = await screen.findByRole('button', { name: '一、水電工程 1 項' })
    const table = within(screen.getByRole('region', { name: /錢花在哪裡/ }))
    expect(table.getByText('占 75%')).toBeInTheDocument()
    expect(table.getByText('占 25%')).toBeInTheDocument()
    expect(row('全室配電')).toHaveClass('items-table__folded')
    fireEvent.click(wiring)
    expect(row('全室配電')).not.toHaveClass('items-table__folded')
    expect(row('平釘天花板')).toHaveClass('items-table__folded')
  })

  it('keeps cost and margin out of the table the client also sees', async () => {
    open(signed)
    const table = await screen.findByRole('region', { name: /錢花在哪裡/ })
    expect(table).not.toHaveTextContent(/成本|毛利|51,234|18,765/)
  })

  it('keeps the signature small beside the status and opens it large', async () => {
    open(signed)
    const small = await screen.findByRole('button', { name: '看大圖：林小安 的簽名' })
    expect(small.parentElement).toHaveTextContent('林小安 於')
    fireEvent.click(small)
    const large = within(screen.getByRole('dialog', { name: '林小安 的簽名' }))
    expect(large.getByRole('img', { name: '林小安 的簽名' })).toHaveAttribute('src', expect.stringContaining('quote'))
    fireEvent.click(large.getByRole('button', { name: '關閉' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('leaves the items of a quote nobody has signed open', async () => {
    open({ ...signed, status: 'sent', signed: false, confirmedAt: null, confirmedBy: '' })
    expect(await screen.findByText('全室配電')).toBeInTheDocument()
    expect(row('全室配電')).not.toHaveClass('items-table__folded')
    expect(screen.queryByRole('button', { name: /的簽名$/ })).toBeNull()
  })
})
