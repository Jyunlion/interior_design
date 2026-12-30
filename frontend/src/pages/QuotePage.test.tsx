import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { InstallmentReconciliation, Quote } from '../api/types.ts'
import { quoteBasis } from '../lib/localDrafts.ts'
import { serveEmptyLists } from '../test/emptyLists.ts'
import QuotePage from './QuotePage.tsx'
import { printedText } from '../test/printed.ts'

const quote: Quote = {
  id: 4,
  caseId: 7,
  version: 1,
  status: 'draft',
  subtotal: 30000,
  discount: 0,
  total: 30000,
  items: [{ trade: '木作', name: '天花板', unit: '坪', quantityMilli: 10000, unitPrice: 3000, brandModel: '', note: '', amount: 30000 }],
  sentAt: null,
  confirmedAt: null,
  confirmedBy: '',
  shareToken: '',
  createdAt: '2026-12-10T02:00:00Z',
  terms: '未含稅',
  signed: false,
  validUntil: '',
  expired: false,
}

function stubServer(current: Quote) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const body = String(input).includes('/link-states') ? [] : String(input).includes('/quotes/') ? current : { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 }
      return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
    }),
  )
}

function renderPage(state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/quotes/4', state }]}>
      <Routes>
        <Route path="/quotes/:quoteId" element={<QuotePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('QuotePage on paper', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it.each(['draft', 'sent', 'confirmed'] as const)('leaves cost and margin off a printed %s quote', async (status) => {
    stubServer({ ...quote, status, shareToken: status === 'draft' ? '' : 'tok', items: [{ ...quote.items[0], unitCost: 2100 }] })
    renderPage()
    expect(await screen.findByRole('region', { name: '報價毛利' })).toHaveTextContent('報價成本NT$ 21,000')
    await waitFor(() => expect(printedText()).toContain('天花板'))
    expect(printedText()).not.toMatch(/成本|毛利|21,000|9,000/)
  })
})

describe('QuotePage unsaved edits', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('restores unsaved edits after leaving and drops them on request', async () => {
    stubServer(quote)
    const first = renderPage()
    fireEvent.change(await screen.findByLabelText(/備註與條款/), { target: { value: '未含稅，付款三期' } })
    first.unmount()

    renderPage()
    expect(await screen.findByDisplayValue('未含稅，付款三期')).toBeTruthy()
    expect(screen.getByText(/還沒儲存的修改/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '放棄修改' }))
    fireEvent.click(screen.getByRole('button', { name: '確定放棄修改' }))
    expect(screen.getByDisplayValue('未含稅')).toBeTruthy()
    expect(screen.queryByText(/還沒儲存的修改/)).toBeNull()
    expect(localStorage.getItem('quoteDraft:4')).toBeNull()
  })

  it('saves unsaved edits before the Excel download', async () => {
    const saved: string[] = []
    const downloads: boolean[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          saved.push((JSON.parse(String(init.body)) as { terms: string }).terms)
          return Promise.resolve(new Response(JSON.stringify({ ...quote, terms: saved[0] }), { headers: { 'Content-Type': 'application/json' } }))
        }
        const body = String(input).includes('/quotes/') ? quote : { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 }
        return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    renderPage()
    const stopWatching = new AbortController()
    const link = await screen.findByRole('link', { name: '下載 Excel' })
    expect(link.getAttribute('href')).toBe('/api/quotes/4/quote.xlsx')
    expect(screen.queryByText('會先儲存剛改的，再下載。')).toBeNull()
    document.addEventListener('click', (event) => { downloads.push(!event.defaultPrevented); event.preventDefault() }, { signal: stopWatching.signal })
    fireEvent.change(screen.getByLabelText(/備註與條款/), { target: { value: '未含稅，付款三期' } })
    expect(screen.getByText('會先儲存剛改的，再下載。')).toBeTruthy()
    fireEvent.click(link)
    await waitFor(() => expect(downloads).toEqual([false, true]))
    expect(saved).toEqual(['未含稅，付款三期'])
    stopWatching.abort()
  })

  it('ignores a local draft once the quote changed on the server', async () => {
    stubServer(quote)
    const first = renderPage()
    fireEvent.change(await screen.findByLabelText(/備註與條款/), { target: { value: '舊手機的修改' } })
    first.unmount()

    stubServer({ ...quote, terms: '另一台裝置改過' })
    renderPage()
    expect(await screen.findByDisplayValue('另一台裝置改過')).toBeTruthy()
    expect(screen.queryByText(/還沒儲存的修改/)).toBeNull()
    await waitFor(() => expect(localStorage.getItem('quoteDraft:4')).toBeNull())
  })
})

describe('QuotePage restored draft with unnamed items', () => {
  const empty: Quote = { ...quote, subtotal: 0, total: 0, items: [], terms: '' }
  const blank = { key: 'old-1', trade: '', name: '', unit: '式', quantity: '1', unitPrice: '', brandModel: '', note: '', deduction: false }
  const ceiling = { ...blank, key: 'old-2', trade: '木作', name: '天花板', unit: '坪', quantity: '10', unitPrice: '3000' }
  const puts: unknown[] = []

  function stubSaving() {
    puts.length = 0
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'PUT') {
          const body = JSON.parse(String(init.body)) as { items: Quote['items']; terms: string }
          puts.push(body)
          return respond({ ...empty, items: body.items, terms: body.terms, subtotal: 30000, total: 30000 })
        }
        return respond(url.includes('/quotes/') ? empty : url.includes('/measurements') ? [] : { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 })
      }),
    )
  }

  function respond(body: unknown) {
    return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
  }

  function restore(drafts: unknown[]) {
    localStorage.setItem('quoteDraft:4', JSON.stringify({ basis: quoteBasis(empty), drafts, terms: '付款三期', discount: '', savedAt: '2026-12-15T14:28:00Z' }))
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('saves without the untouched blank row left from starting the quote', async () => {
    stubSaving()
    restore([blank, ceiling])
    renderPage()
    expect(await screen.findByText(/已還原 12\/15 22:28 還沒儲存的修改/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText(/已儲存 \d\d:\d\d/)).toBeInTheDocument()
    expect(puts).toEqual([expect.objectContaining({ items: [expect.objectContaining({ name: '天花板', quantityMilli: 10000, unitPrice: 3000 })] })])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('opens an unnamed item at its name when saving stops there, and lets it be deleted', async () => {
    stubSaving()
    restore([{ ...blank, unitPrice: '500' }, ceiling])
    renderPage()
    const unnamed = await screen.findByRole('button', { name: /第 1 項（未命名）/ })
    expect(unnamed).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText(/已還原 12\/15 22:28 還沒儲存的修改/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /天花板/ }))

    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('第 1 項缺名稱')).toBeInTheDocument()
    expect(unnamed).toHaveAttribute('aria-expanded', 'true')
    const name = screen.getByLabelText('項目名稱')
    expect(name).toHaveFocus()
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('請填項目名稱；不需要這一項，按「⋯」刪除')).toBeInTheDocument()
    expect(puts).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: '第 1 項其他動作' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '刪除' }))
    expect(screen.queryByRole('button', { name: /未命名/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText(/已儲存 \d\d:\d\d/)).toBeInTheDocument()
    expect(puts).toHaveLength(1)
  })

  it('keeps adding, the one total and what it is made of in the bar', async () => {
    stubSaving()
    restore([ceiling])
    renderPage()
    const add = await screen.findByRole('button', { name: '＋ 加項目' })
    expect(add.closest('.action-bar')).not.toBeNull()
    fireEvent.change(screen.getByLabelText(/優惠折讓/), { target: { value: '1000' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /營業稅/ }))
    expect(screen.queryByText(/^合計/)).toBeNull()
    expect(screen.getAllByText('NT$ 30,450')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /^尚未儲存/ }))
    expect(within(screen.getByRole('group', { name: '報價狀態' })).getByText(/^項目合計 NT\$\s30,000・折讓 -NT\$\s1,000・營業稅 NT\$\s1,450$/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /天花板/ }))
    expect(screen.getAllByRole('button', { name: '＋ 加項目' }).every((button) => button.closest('.action-bar') === null)).toBe(true)
  })

  it('shows the save status as the quote changes and saves', async () => {
    stubSaving()
    restore([{ ...blank, unitPrice: '500', name: '天花板' }])
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /^尚未儲存/ }))
    expect(within(screen.getByRole('group', { name: '報價狀態' })).getByText(/有變更尚未儲存/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText(/已儲存 \d\d:\d\d，沒有未儲存的變更/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^已儲存 \d\d:\d\d/ }))
    expect(screen.queryByRole('group', { name: '報價狀態' })).toBeNull()
  })

  it('says in full that saving failed without opening the details', async () => {
    stubSaving()
    const stubbed = fetch
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      init?.method === 'PUT' ? Promise.resolve(new Response(JSON.stringify({ error: 'x', message: '伺服器忙線' }), { status: 500, headers: { 'Content-Type': 'application/json' } })) : stubbed(input, init),
    ))
    restore([ceiling])
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '儲存' }))
    expect(await screen.findByText('儲存失敗，修改還在，請再按儲存')).toHaveAttribute('role', 'alert')
  })
})

describe('QuotePage studio profile reminder', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  function stubWithStudio(studio: Record<string, unknown>) {
    const posts: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          posts.push(url)
          return Promise.resolve(new Response(JSON.stringify({ ...quote, status: 'sent', shareToken: 'tok' }), { headers: { 'Content-Type': 'application/json' } }))
        }
        const body = url.endsWith('/studio') ? studio : url.endsWith('/link-states') ? [] : url.includes('/quotes/') ? quote : { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 }
        return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    serveEmptyLists()
    return posts
  }

  it('points to the studio profile before the first quote goes out and remembers sending anyway', async () => {
    const posts = stubWithStudio({ name: '', phone: '', lineId: '', bankAccount: '' })
    const first = renderPage()
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/studio', expect.anything()))
    fireEvent.click(await screen.findByRole('button', { name: '送給業主確認' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('業主連結會顯示工作室名稱與聯絡方式，你還沒填')
    expect(screen.getByRole('link', { name: '填工作室資料' })).toHaveAttribute('href', '/studio?return=%2F&need=contact')
    expect(posts).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: '先不填' }))
    expect(posts).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))
    await waitFor(() => expect(posts).toEqual(['/api/quotes/4/send']))
    first.unmount()

    renderPage()
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/studio', expect.anything()))
    fireEvent.click(await screen.findByRole('button', { name: '送給業主確認' }))
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('counts items without a price above the bottom bar and blocks sending until they are filled', async () => {
    const posts = stubWithStudio({ name: '小宅設計', phone: '0912345678', lineId: '', bankAccount: '' })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /天花板/ }))
    fireEvent.change(screen.getByLabelText('單價（元）'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: '完成這一項' }))
    expect(within(screen.getByRole('button', { name: /天花板/ })).getByText('未定價')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '送給業主確認' })).toHaveClass('button--secondary')

    fireEvent.click(screen.getByRole('button', { name: /還有 1 項未填單價/ }))
    expect(screen.getByLabelText('單價（元）')).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: '完成這一項' }))

    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/studio', expect.anything()))
    fireEvent.click(screen.getByRole('button', { name: '送給業主確認' }))
    expect(await screen.findByText('還有 1 項未填單價：第 1 項「天花板」。填好單價才能儲存或送出。')).toBeInTheDocument()
    expect(screen.getByLabelText('單價（元）')).toHaveAttribute('aria-invalid', 'true')
    expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false)
    expect(posts).toEqual([])

    fireEvent.change(screen.getByLabelText('單價（元）'), { target: { value: '3000' } })
    expect(screen.queryByRole('button', { name: /未填單價/ })).toBeNull()
  })
})

describe('QuotePage crew prices', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it.each([
    ['above the items of a draft that already has some', 'draft' as const, Node.DOCUMENT_POSITION_FOLLOWING],
    ['below the items of a new, still empty draft', 'empty' as const, Node.DOCUMENT_POSITION_PRECEDING],
  ])('offers asking crews %s', async (_, kind, position) => {
    const current = kind === 'empty' ? { ...quote, items: [] } : quote
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        const body = url.includes('/crew-prices') ? { location: '', requests: [{ id: 5, trade: '木作', location: '', note: '', lines: [], quotes: [], createdAt: '2026-12-20T00:00:00Z' }] } : url.includes('/quotes/') ? current : { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 }
        return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    renderPage()
    const prices = await screen.findByText('師傅報價')
    const terms = screen.getByLabelText(/優惠折讓/)
    const items = document.querySelector('.items') ?? screen.getAllByRole('button', { name: /項目|天花板/ })[0]
    expect(terms).toBeInTheDocument()
    expect(prices.compareDocumentPosition(items) & position).toBe(position)
  })
})

describe('QuotePage awaiting client confirmation', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  const sent: Quote = { ...quote, status: 'sent', shareToken: 'tok123', sentAt: '2026-12-10T03:00:00Z' }

  function stubSent(opens: unknown[]) {
    const posts: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          posts.push(url)
          return Promise.resolve(new Response(JSON.stringify({ ...sent, status: 'draft', shareToken: '' }), { headers: { 'Content-Type': 'application/json' } }))
        }
        const body = url.endsWith('/link-states') ? opens : url.includes('/quotes/') ? sent : { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 }
        return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    return posts
  }

  it('sends the link from the action bar and shows whether the client opened the link', async () => {
    stubSent([{ kind: 'quote', targetId: 4, firstOpenedAt: '2026-12-10T05:00:00Z', lastOpenedAt: '2026-12-10T05:00:00Z', openCount: 2 }])
    renderPage()
    const card = await screen.findByRole('region', { name: '業主連結' })
    expect(card).toHaveTextContent('等待業主確認')
    await waitFor(() => expect(card).toHaveTextContent(/業主看過 .*，共開了 2 次/))
    const line = await screen.findByRole('link', { name: '再傳一次' })
    expect(line.closest('.action-bar')).not.toBeNull()
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('/s/tok123')
    expect(within(card).getByRole('link', { name: '預覽業主畫面' })).toHaveAttribute('href', expect.stringContaining('/s/tok123'))
    expect(screen.getByRole('button', { name: '複製文字' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '收回來改' }).closest('.action-bar')).toBeNull()
  })

  it('shows the link was not opened yet', async () => {
    stubSent([])
    renderPage()
    const card = await screen.findByRole('region', { name: '業主連結' })
    await waitFor(() => expect(card).toHaveTextContent('還沒傳給業主'))
  })

  it('says it was sent as soon as the designer leaves for LINE, and lets them take it back', async () => {
    const posts = stubSent([])
    renderPage()
    const card = await screen.findByRole('region', { name: '業主連結' })
    await waitFor(() => expect(card).toHaveTextContent('還沒傳給業主'))
    fireEvent.click(await screen.findByRole('link', { name: '傳到 LINE' }))
    await waitFor(() => expect(posts).toContain('/api/share-links/tok123/sent'))
  })

  it('asks before withdrawing and explains the client link stops working', async () => {
    const posts = stubSent([])
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '收回來改' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('業主手上的連結會失效')
    fireEvent.click(screen.getByRole('button', { name: '先不收回' }))
    expect(posts).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: '收回來改' }))
    fireEvent.click(screen.getByRole('button', { name: '確定收回' }))
    await waitFor(() => expect(posts).toEqual(['/api/quotes/4/withdraw']))
    expect(await screen.findByText(/^收回來了，業主手上的舊連結已失效/)).toBeTruthy()
    expect(screen.queryByRole('region', { name: '業主連結' })).toBeNull()
  })

  it('lands on the items after taking the quote back', async () => {
    stubSent([])
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '收回來改' }))
    fireEvent.click(screen.getByRole('button', { name: '確定收回' }))
    const landed = await screen.findByText(/^收回來了/)
    await waitFor(() => expect(landed).toHaveFocus())
    expect(landed.nextElementSibling).toHaveTextContent('天花板')
  })
})

describe('QuotePage valid-until date', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    localStorage.clear()
  })

  function stubValidity(current: Quote) {
    const puts: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST' && url.endsWith('/reminded')) {
          puts.push({ reminded: url })
          return Promise.resolve(new Response(JSON.stringify({ ...current, lastRemindedAt: '2026-12-29T03:00:00Z', remindCount: 2 }), { headers: { 'Content-Type': 'application/json' } }))
        }
        if (init?.method === 'PUT' && url.endsWith('/valid-until')) {
          const body = JSON.parse(String(init.body)) as { validUntil: string }
          puts.push(body)
          return Promise.resolve(new Response(JSON.stringify({ ...current, validUntil: body.validUntil, expired: false }), { headers: { 'Content-Type': 'application/json' } }))
        }
        const body = url.endsWith('/link-states') ? [] : url.includes('/quotes/') ? current : { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 }
        return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    return puts
  }

  it('shows an expired quote and extends it 30 days from today in one tap', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-05T02:00:00Z'))
    const puts = stubValidity({ ...quote, status: 'sent', shareToken: 'tok', sentAt: '2026-12-01T02:00:00Z', validUntil: '2026-12-31', expired: true })
    renderPage()
    const box = await screen.findByRole('region', { name: '報價有效期限' })
    expect(box).toHaveTextContent('報價有效至 2026/12/31')
    expect(box).toHaveTextContent('已過期')
    fireEvent.click(screen.getByRole('button', { name: '延長 30 天' }))
    await waitFor(() => expect(puts).toEqual([{ validUntil: '2027-02-04' }]))
    expect(await screen.findByText('報價有效期限已改為 2027/02/04')).toBeTruthy()
    expect(screen.getByRole('region', { name: '報價有效期限' })).not.toHaveTextContent('已過期')
  })

  it('reminds the client on LINE about a quote expiring soon and shows when', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-29T02:00:00Z'))
    const puts = stubValidity({ ...quote, status: 'sent', shareToken: 'tok', sentAt: '2026-12-01T02:00:00Z', validUntil: '2026-12-31' })
    renderPage()
    const box = await screen.findByRole('region', { name: '報價有效期限' })
    const remind = await within(box).findByRole('link', { name: 'LINE 提醒業主' })
    const text = decodeURIComponent(remind.getAttribute('href') ?? '')
    expect(text).toContain('王先生您好，之前傳給您的報價有效到 12/31（四），如果有任何想調整的地方歡迎跟我說，確認沒問題的話可以點連結簽名：')
    expect(text).toContain('/s/tok')
    fireEvent.click(remind)
    await waitFor(() => expect(puts).toEqual([{ reminded: '/api/quotes/4/reminded' }]))
    expect(await within(box).findByText('上次提醒 12/29・共 2 次')).toBeTruthy()
  })

  it('asks whether to update an expired quote instead of sending a dead signing link', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-05T02:00:00Z'))
    stubValidity({ ...quote, status: 'sent', shareToken: 'tok', sentAt: '2026-12-01T02:00:00Z', validUntil: '2026-12-31', expired: true })
    renderPage()
    const box = await screen.findByRole('region', { name: '報價有效期限' })
    const text = decodeURIComponent((await within(box).findByRole('link', { name: 'LINE 提醒業主' })).getAttribute('href') ?? '')
    expect(text).toContain('已經過期了')
    expect(text).toContain('更新一份報價')
    expect(text).not.toContain('/s/tok')
  })

  it('lets the designer pick another date and puts the date in the LINE message', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T02:00:00Z'))
    const puts = stubValidity({ ...quote, status: 'sent', shareToken: 'tok', sentAt: '2026-12-10T02:00:00Z', validUntil: '2027-01-09' })
    renderPage()
    await screen.findByRole('region', { name: '報價有效期限' })
    expect(screen.queryByRole('link', { name: 'LINE 提醒業主' })).toBeNull()
    const lineLink = (await screen.findAllByRole('link', { name: '傳到 LINE' }))[0]
    expect(decodeURIComponent(lineLink.getAttribute('href') ?? '')).toContain('報價有效至 1/9（六）')
    fireEvent.click(screen.getByRole('button', { name: '選日期' }))
    const input = screen.getByLabelText('報價有效至')
    expect(input).toHaveAttribute('min', '2026-12-10')
    fireEvent.change(input, { target: { value: '2027-01-20' } })
    fireEvent.click(screen.getByRole('button', { name: '改成這天' }))
    await waitFor(() => expect(puts).toEqual([{ validUntil: '2027-01-20' }]))
  })

  it('offers a 30-day limit for a quote sent before validity existed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T02:00:00Z'))
    const puts = stubValidity({ ...quote, status: 'sent', shareToken: 'tok', sentAt: '2026-11-01T02:00:00Z' })
    renderPage()
    expect(await screen.findByText('未設有效期限，業主隨時可以簽')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '設為 30 天' }))
    await waitFor(() => expect(puts).toEqual([{ validUntil: '2027-01-09' }]))
  })

  it('has no validity controls on a draft', async () => {
    stubServer(quote)
    renderPage()
    await screen.findByRole('button', { name: '送給業主確認' })
    expect(screen.queryByRole('region', { name: '報價有效期限' })).toBeNull()
  })
})

describe('QuotePage copied from another case', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  const ceiling = { trade: '木作', name: '天花板', unit: '坪', quantityMilli: 10000 }
  const cabinet = { trade: '木作', name: '系統櫃', unit: '尺', quantityMilli: 8000 }

  it('asks to check 坪 quantities when the source case had a different area, also after reopening', async () => {
    const copied: Quote = {
      ...quote,
      items: [...quote.items, { ...cabinet, unitPrice: 6000, brandModel: '', note: '', amount: 48000 }],
      areaCheck: { sourcePing: 28, items: [ceiling, cabinet] },
    }
    stubServer(copied)
    const first = renderPage()
    expect(await screen.findByText('舊案 28 坪、本案 30 坪，以坪計的 1 項請檢查數量。')).toBeTruthy()
    first.unmount()

    renderPage()
    expect(await screen.findByText('舊案 28 坪、本案 30 坪，以坪計的 1 項請檢查數量。')).toBeTruthy()
    expect(screen.getByRole('button', { name: /天花板.*請檢查數量/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /系統櫃.*請檢查數量/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /天花板/ }))
    fireEvent.change(screen.getByLabelText('數量'), { target: { value: '9.3' } })
    expect(screen.queryByText(/請檢查數量/)).toBeNull()
  })

  it('stays quiet once a saved quantity differs from the copied one', async () => {
    stubServer({
      ...quote,
      items: [{ ...ceiling, quantityMilli: 9300, unitPrice: 3000, brandModel: '', note: '', amount: 27900 }],
      areaCheck: { sourcePing: 28, items: [ceiling] },
    })
    renderPage()
    expect(await screen.findByLabelText(/備註與條款/)).toBeTruthy()
    expect(screen.queryByText(/請檢查數量/)).toBeNull()
  })

  it('says nothing when the areas match or the quote was not copied', async () => {
    stubServer({ ...quote, areaCheck: { sourcePing: 30, items: [ceiling] } })
    const first = renderPage()
    expect(await screen.findByLabelText(/備註與條款/)).toBeTruthy()
    expect(screen.queryByText(/請檢查數量/)).toBeNull()
    first.unmount()

    stubServer(quote)
    renderPage()
    expect(await screen.findByLabelText(/備註與條款/)).toBeTruthy()
    expect(screen.queryByText(/請檢查數量/)).toBeNull()
  })

  it('remembers on the server that the designer dismissed the reminder', async () => {
    const copied = { ...quote, areaCheck: { sourcePing: 28, items: [ceiling] } }
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const body = init?.method === 'DELETE' ? { ...copied, areaCheck: null } : url.includes('/quotes/') ? copied : { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 }
      return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '數量沒問題' }))
    expect(screen.queryByText(/請檢查數量/)).toBeNull()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/quotes/4/area-check', expect.objectContaining({ method: 'DELETE' })))
  })
})

describe('QuotePage case hint', () => {
  afterEach(() => vi.unstubAllGlobals())

  function stubSlowServer(held = ['/api/quotes/4']) {
    const releases = new Map<string, () => void>()
    const gates = new Map(
      held.map((url) => [
        url,
        new Promise<void>((resolve) => {
          releases.set(url, resolve)
        }),
      ]),
    )
    const requested: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        requested.push(url)
        await gates.get(url)
        const body =
          url === '/api/quotes/4'
            ? quote
            : url === '/api/studio'
              ? { name: '木子設計', targetMarginPercent: 30 }
              : url.endsWith('/measurements') || url.endsWith('/link-states')
                ? []
                : url === '/api/cases/7'
                  ? { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 }
                  : { id: 9, name: '李宅', clientName: '李小姐', areaPing: 20 }
        return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
      }),
    )
    return { requested, release: (url = '/api/quotes/4') => releases.get(url)?.() }
  }

  function renderAt(entry: string) {
    return render(
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/quotes/:quoteId" element={<QuotePage />} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('loads the hinted case alongside the quote and reuses those responses', async () => {
    const { requested, release } = stubSlowServer()
    renderAt('/quotes/4?case=7')
    await waitFor(() => expect(requested).toEqual(expect.arrayContaining(['/api/quotes/4', '/api/cases/7', '/api/cases/7/measurements', '/api/cases/7/link-states'])))
    release()
    expect(await screen.findByText('王宅，點項目即可修改')).toBeInTheDocument()
    await waitFor(() => expect(requested.filter((url) => url.startsWith('/api/cases/7')).sort()).toEqual(['/api/cases/7', '/api/cases/7/aircons', '/api/cases/7/cabinets', '/api/cases/7/client-requests', '/api/cases/7/crew-prices', '/api/cases/7/doors', '/api/cases/7/estimates', '/api/cases/7/lights', '/api/cases/7/link-states', '/api/cases/7/measurements', '/api/cases/7/needs', '/api/cases/7/outlets', '/api/cases/7/payments', '/api/cases/7/surfaces']))
    expect(requested.filter((url) => url === '/api/studio')).toHaveLength(1)
  })

  it('ignores a hint for another case and loads the case the quote belongs to', async () => {
    const { requested, release } = stubSlowServer()
    renderAt('/quotes/4?case=9')
    await waitFor(() => expect(requested).toContain('/api/cases/9'))
    release()
    expect(await screen.findByText('王宅，點項目即可修改')).toBeInTheDocument()
    await waitFor(() => expect(requested).toEqual(expect.arrayContaining(['/api/cases/7', '/api/cases/7/measurements', '/api/cases/7/link-states'])))
    expect(screen.queryByText(/李宅/)).not.toBeInTheDocument()
  })

  it('waits for the quote before loading its case when the link has no hint', async () => {
    const { requested, release } = stubSlowServer()
    renderAt('/quotes/4')
    await waitFor(() => expect(requested).toContain('/api/quotes/4'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(requested.filter((url) => url.startsWith('/api/cases/'))).toEqual([])
    release()
    expect(await screen.findByText('王宅，點項目即可修改')).toBeInTheDocument()
    expect(requested).toContain('/api/cases/7')
  })

  it('loads the spaces of a draft quote without waiting for its case', async () => {
    const { requested, release } = stubSlowServer(['/api/quotes/4', '/api/cases/7'])
    renderAt('/quotes/4')
    await waitFor(() => expect(requested).toContain('/api/quotes/4'))
    release()
    await waitFor(() => expect(requested).toEqual(expect.arrayContaining(['/api/cases/7', '/api/cases/7/measurements'])))
    release('/api/cases/7')
    expect(await screen.findByText('王宅，點項目即可修改')).toBeInTheDocument()
  })
})

describe('QuotePage payment milestones', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  const studio = { name: '小宅設計', phone: '0912345678', lineId: 'xiao', bankAccount: '' }

  function milestone(id: number, name: string, amount: number) {
    return { id, caseId: 7, position: id, name, amount, requestedAt: null, paidAt: null, paidRecordedAt: null, paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [] }
  }

  function stubPayments(initial: unknown[], splitTotal = 30000, current: Quote = quote, basis = 'quote', reconciliation?: InstallmentReconciliation) {
    const calls: { method: string; url: string; body?: unknown }[] = []
    let milestones = initial
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        const body = init?.body ? JSON.parse(String(init.body)) : undefined
        calls.push({ method, url, body })
        let result: unknown
        if (url.endsWith('/payments') && method === 'PUT') {
          milestones = (body as { milestones: { name: string; amount: number }[] }).milestones.map((m, i) => milestone(i + 1, m.name, m.amount))
          result = { milestones, suggested: [], designFees: [], advances: [], unbilledAdvances: [], splitBase: { total: splitTotal, basis }, reconciliation }
        } else if (url.endsWith('/payments')) {
          result = { milestones, suggested: [], designFees: [], advances: [], unbilledAdvances: [], splitBase: { total: splitTotal, basis }, reconciliation }
        } else if (url === '/api/quotes/4' && method === 'PUT') {
          result = { ...current, items: body.items, terms: body.terms, subtotal: 40000, total: 40000 }
        } else if (url.endsWith('/send')) {
          result = { ...current, status: 'sent', shareToken: 'tok' }
        } else if (url.endsWith('/studio')) {
          result = studio
        } else if (url.endsWith('/link-states') || url.endsWith('/measurements')) {
          result = []
        } else if (url.includes('/quotes/')) {
          result = current
        } else {
          result = { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 }
        }
        return Promise.resolve(new Response(JSON.stringify(result), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    serveEmptyLists()
    return calls
  }

  it('lists the case milestones with share and amount and links to billing', async () => {
    stubPayments([milestone(1, '簽約', 9000), milestone(2, '完工驗收', 21000)])
    renderPage()
    const section = await screen.findByRole('region', { name: '付款分期' })
    expect(within(section).getByText('第 1 期 簽約')).toBeInTheDocument()
    expect(within(section).getByText('30%')).toBeInTheDocument()
    expect(within(section).getByText('NT$ 21,000')).toBeInTheDocument()
    expect(within(section).getByRole('link', { name: '到帳務修改' })).toHaveAttribute('href', '/cases/7?tab=payments#milestone-split')
    expect(within(section).getByRole('button', { name: '這份分期會不會要我先墊錢？' })).toBeInTheDocument()
    expect(within(section).queryByRole('group', { name: '常用分期' })).toBeNull()
  })

  it('marks the installments as not updated until the new total is saved', async () => {
    const calls = stubPayments([milestone(1, '簽約', 9000), milestone(2, '完工驗收', 21000)])
    renderPage()
    const section = await screen.findByRole('region', { name: '付款分期' })
    expect(within(section).queryByText('儲存後更新')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /天花板/ }))
    fireEvent.change(screen.getByLabelText('單價（元）'), { target: { value: '4000' } })
    expect(within(section).getByRole('status')).toHaveTextContent(`總計改成 NT$ 40,000 了。下面還是照 NT$ ${quote.total.toLocaleString()} 排的金額，按「儲存」後各期會一起更新。`)
    expect(within(section).getAllByText('儲存後更新')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(within(section).queryByText('儲存後更新')).toBeNull())
    expect(calls.map((call) => call.method)).toContain('PUT')
  })

  it('leaves the installments of a confirmed quote alone while a new version is edited', async () => {
    stubPayments([milestone(1, '簽約', 9000), milestone(2, '完工驗收', 21000)], 30000, quote, 'contract')
    renderPage()
    const section = await screen.findByRole('region', { name: '付款分期' })
    fireEvent.change(screen.getByLabelText(/優惠折讓/), { target: { value: '1000' } })
    expect(within(section).queryByText('儲存後更新')).toBeNull()
  })

  it('tells which version and which change orders the installments add up to', async () => {
    const found = { version: quote.version - 1, total: 33000, text: '報價 NT$ 30,000 ＋ 已簽變更單 NT$ 3,000 ＝ 各期合計 NT$ 33,000', otherVersionText: '各期目前照上一版報價排' }
    stubPayments([milestone(1, '簽約', 33000)], 33000, { ...quote, total: 30000 }, 'contract', found)
    renderPage()
    expect(await screen.findByText('各期目前照上一版報價排')).toBeInTheDocument()
  })

  it('refreshes the split after a new price is sent', async () => {
    let total = 105000
    let status: Quote['status'] = 'sent'
    const reply = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
    const current = () => ({ ...quote, status, total, subtotal: total, shareToken: status === 'sent' ? 'tok' : '' })
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/payments')) {
          return reply({ milestones: [milestone(1, '簽約', total * 0.3), milestone(2, '完工', total * 0.7)], suggested: [], designFees: [], advances: [], unbilledAdvances: [], splitBase: { total, basis: 'quote' } })
        }
        if (url === '/api/quotes/4' && init?.method === 'PUT') {
          total = 210000
        } else if (url.endsWith('/withdraw') || url.endsWith('/send')) {
          status = url.endsWith('/send') ? 'sent' : 'draft'
        }
        if (url.includes('/quotes/')) {
          return reply(current())
        }
        return reply(url.endsWith('/studio') ? studio : url.endsWith('/cases/7') ? { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 } : [])
      }),
    )
    serveEmptyLists()
    renderPage()
    const section = await screen.findByRole('region', { name: '付款分期' })
    expect(section).toHaveTextContent('NT$ 31,500')
    fireEvent.click(screen.getByRole('button', { name: '收回來改' }))
    fireEvent.click(screen.getByRole('button', { name: '確定收回' }))
    fireEvent.change(await screen.findByLabelText(/備註與條款/), { target: { value: '改價' } })
    fireEvent.click(screen.getByRole('button', { name: '送給業主確認' }))
    await waitFor(() => expect(screen.getByRole('region', { name: '付款分期' })).toHaveTextContent('NT$ 63,000'))
    expect(screen.getByRole('region', { name: '付款分期' })).not.toHaveTextContent('NT$ 31,500')
    expect(await screen.findByRole('region', { name: '業主連結' })).toBeInTheDocument()
  })

  it('explains what a revision does to periods that are not billed yet', async () => {
    stubPayments([milestone(1, '簽約', 9000), milestone(2, '完工驗收', 21000)], 30000, quote, 'contract')
    renderPage()
    expect(await screen.findByText('業主確認這一版後，還沒請款的各期會照比例調整；都請過款就多一期。')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '這份分期會不會要我先墊錢？' })).toBeNull()
  })

  it('sets milestones from a template on the quote page', async () => {
    const calls = stubPayments([])
    renderPage()
    const section = await screen.findByRole('region', { name: '付款分期' })
    fireEvent.click(within(section).getByRole('button', { name: '3 期 30/40/30' }))
    expect(await within(section).findByText('第 2 期 木作進場')).toBeInTheDocument()
    expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({
      milestones: [
        { name: '簽約', amount: 9000, percentMilli: 30000 },
        { name: '木作進場', amount: 12000, percentMilli: 40000 },
        { name: '完工驗收', amount: 9000, percentMilli: 30000 },
      ],
    })
    expect(screen.getByText('已排好付款分期（3 期 30/40/30）')).toBeInTheDocument()
  })

  it('names the trade milestone after a trade the quote actually has', async () => {
    const plumbingOnly: Quote = {
      ...quote,
      items: [
        { trade: '拆除工程', name: '拆除地磚', unit: '坪', quantityMilli: 10000, unitPrice: 800, brandModel: '', note: '', amount: 8000 },
        { trade: '水電', name: '全室配線', unit: '式', quantityMilli: 1000, unitPrice: 22000, brandModel: '', note: '', amount: 22000 },
      ],
    }
    const calls = stubPayments([], 30000, plumbingOnly)
    renderPage()
    const section = await screen.findByRole('region', { name: '付款分期' })
    fireEvent.click(within(section).getByRole('button', { name: '3 期 30/40/30' }))
    expect(await within(section).findByText('第 2 期 水電進場')).toBeInTheDocument()
    expect(calls.find((call) => call.method === 'PUT' && call.url.endsWith('/payments'))?.body).toEqual({
      milestones: [
        { name: '簽約', amount: 9000, percentMilli: 30000 },
        { name: '水電進場', amount: 12000, percentMilli: 40000 },
        { name: '完工驗收', amount: 9000, percentMilli: 30000 },
      ],
    })
    expect(screen.getByText('已排好付款分期（3 期 30/40/30）')).toBeInTheDocument()
    expect(within(section).getByText('報價裡沒有範本寫的工種，所以「木作進場」改叫「水電進場」。')).toBeInTheDocument()
  })

  it('saves unsaved quote edits before splitting so amounts follow the new total', async () => {
    const calls = stubPayments([], 40000)
    renderPage()
    fireEvent.change(await screen.findByLabelText(/備註與條款/), { target: { value: '未含稅，付款三期' } })
    fireEvent.click(await screen.findByRole('button', { name: '4 期 30/30/30/10' }))
    expect(await screen.findByText('第 4 期 驗收尾款')).toBeInTheDocument()
    const puts = calls.filter((call) => call.method === 'PUT').map((call) => call.url)
    expect(puts).toEqual(['/api/quotes/4', '/api/cases/7/payments'])
    expect(calls.filter((call) => call.method === 'PUT')[1].body).toEqual(expect.objectContaining({ milestones: expect.arrayContaining([{ name: '驗收尾款', amount: 4000, percentMilli: 10000 }]) }))
  })

  it.each([
    ['數量', '還有 1 項沒填數量'],
    ['單價（元）', '還有 1 項沒填單價'],
  ])('applies the split while a line has no %s and says the quote is not saved', async (label, reason) => {
    const calls = stubPayments([])
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /天花板/ }))
    fireEvent.change(screen.getByLabelText(label), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: '完成這一項' }))
    fireEvent.click(await screen.findByRole('button', { name: '3 期 30/40/30' }))
    expect(await screen.findByText('第 2 期 木作進場')).toBeInTheDocument()
    expect(calls.filter((call) => call.method === 'PUT').map((call) => call.url)).toEqual(['/api/cases/7/payments'])
    expect(screen.getByText(`已排好付款分期（3 期 30/40/30）。${reason}，報價還沒儲存`)).toBeInTheDocument()
    expect(screen.queryByLabelText(label)).toBeNull()
  })

  it('says the split was not applied when saving the quote fails', async () => {
    stubPayments([])
    const stubbed = fetch
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      init?.method === 'PUT' && String(input) === '/api/quotes/4' ? Promise.resolve(new Response(JSON.stringify({ error: 'x', message: '伺服器忙線' }), { status: 500, headers: { 'Content-Type': 'application/json' } })) : stubbed(input, init),
    ))
    renderPage()
    fireEvent.change(await screen.findByLabelText(/備註與條款/), { target: { value: '付款三期' } })
    fireEvent.click(await screen.findByRole('button', { name: '3 期 30/40/30' }))
    expect(await screen.findByText(/付款分期還沒套用，請再點一次「3 期 30\/40\/30」。$/)).toBeInTheDocument()
  })

  it('reminds before sending without milestones and sends anyway on request', async () => {
    const calls = stubPayments([])
    renderPage()
    await screen.findByRole('region', { name: '付款分期' })
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/studio', expect.anything()))
    fireEvent.click(screen.getByRole('button', { name: '送給業主確認' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('還沒設付款分期，業主看不到分幾期')
    expect(calls.some((call) => call.url.endsWith('/send'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '先設分期' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('group', { name: '常用分期' })).toHaveFocus()
    expect(calls.some((call) => call.url.endsWith('/send'))).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: '送給業主確認' }))
    fireEvent.click(await screen.findByRole('button', { name: '照樣傳' }))
    await waitFor(() => expect(calls.some((call) => call.url === '/api/quotes/4/send')).toBe(true))
  })

  it('sends without a reminder when milestones exist', async () => {
    const calls = stubPayments([milestone(1, '簽約', 30000)])
    renderPage()
    await screen.findByText('第 1 期 簽約')
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/studio', expect.anything()))
    fireEvent.click(screen.getByRole('button', { name: '送給業主確認' }))
    await waitFor(() => expect(calls.some((call) => call.url === '/api/quotes/4/send')).toBe(true))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('QuotePage version diff', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('shows what changed since the previous version and hides it while editing', async () => {
    stubServer({
      ...quote,
      version: 2,
      versionDiff: {
        previousVersion: 1,
        added: [],
        removed: [],
        changed: [
          {
            before: { trade: '木作', name: '天花板', unit: '坪', quantityMilli: 8000, unitPrice: 3000, amount: 24000 },
            after: { trade: '木作', name: '天花板', unit: '坪', quantityMilli: 10000, unitPrice: 3000, amount: 30000 },
          },
        ],
        discountBefore: 0,
        discountAfter: 0,
        totalBefore: 24000,
        totalAfter: 30000,
        totalDelta: 6000,
      },
    })
    renderPage()
    const summary = (await screen.findByText('和上一版比較（第 1 版）')).closest('summary') as HTMLElement
    expect(summary).toHaveTextContent('比上一版多 NT$ 6,000')
    expect(screen.getByText('數量 8 坪 → 10 坪')).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('例：抹零 3456'), { target: { value: '100' } })
    expect(screen.queryByText('和上一版比較（第 1 版）')).toBeNull()
  })

  it('tells the client in the LINE message how much the new version changed and why', async () => {
    const sentQuote: Quote = {
      ...quote,
      version: 2,
      status: 'sent',
      shareToken: 'tok123',
      sentAt: '2026-12-10T03:00:00Z',
      total: 22000,
      versionDiff: {
        previousVersion: 1,
        added: [{ trade: '系統櫃', name: '衣櫃', unit: '尺', quantityMilli: 4000, unitPrice: 5000, amount: 20000 }],
        removed: [{ trade: '木作', name: '木作踢腳板', unit: '尺', quantityMilli: 10000, unitPrice: 300, amount: 3000 }],
        changed: [
          {
            before: { trade: '拆除', name: '拆除工程', unit: '式', quantityMilli: 3000, unitPrice: 10000, amount: 30000 },
            after: { trade: '拆除', name: '拆除工程', unit: '式', quantityMilli: 2000, unitPrice: 10000, amount: 20000 },
          },
        ],
        discountBefore: 0,
        discountAfter: 15000,
        totalBefore: 20000,
        totalAfter: 22000,
        totalDelta: 2000,
      },
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        const body = url.endsWith('/link-states') ? [] : url.includes('/quotes/') ? sentQuote : { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 }
        return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    renderPage()
    const text = decodeURIComponent((await screen.findByRole('link', { name: '傳到 LINE' })).getAttribute('href') ?? '')
    expect(text).toContain(
      '第 2 版報價共 NT$ 22,000。\n這版比上一版多 NT$ 2,000，主要調整：新增 衣櫃、拆除工程數量 3→2、刪除 木作踢腳板；優惠折讓 NT$ 0→NT$ 15,000。\n請點連結',
    )
  })
})

describe('QuotePage default unit reminder', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  const studio = { name: '小宅設計', phone: '0912345678', lineId: 'xiao', bankAccount: '' }
  const typed: Quote = {
    ...quote,
    items: [
      { trade: '水電', name: '插座新增', unit: '式', quantityMilli: 4000, unitPrice: 5000, brandModel: '', note: '', amount: 20000 },
      { trade: '木作', name: '天花板', unit: '坪', quantityMilli: 10000, unitPrice: 3000, brandModel: '', note: '', amount: 30000 },
    ],
  }
  const libraryItem = { id: 1, trade: '水電', name: '插座新增', unit: '處', unitPrice: 1500, brandModel: '國際牌', unitCost: 900, useCount: 3 }
  const milestone = { id: 1, caseId: 7, position: 1, name: '簽約', amount: 30000, requestedAt: null, paidAt: null, paidRecordedAt: null, paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [] }

  function stubCatalog(current: Quote, catalog: unknown[]) {
    const calls: { method: string; url: string; body?: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        const body = init?.body ? JSON.parse(String(init.body)) : undefined
        calls.push({ method, url, body })
        let result: unknown
        if (url.startsWith('/api/catalog')) {
          result = catalog
        } else if (url.endsWith('/payments')) {
          result = { milestones: [milestone], suggested: [], designFees: [], advances: [], unbilledAdvances: [], splitBase: { total: 30000, basis: 'quote' } }
        } else if (url === '/api/quotes/4' && method === 'PUT') {
          result = { ...current, items: body.items }
        } else if (url.endsWith('/send')) {
          result = { ...current, status: 'sent', shareToken: 'tok' }
        } else if (url.endsWith('/studio')) {
          result = studio
        } else if (url.endsWith('/link-states') || url.endsWith('/measurements')) {
          result = []
        } else if (url.includes('/quotes/')) {
          result = current
        } else {
          result = { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 }
        }
        return Promise.resolve(new Response(JSON.stringify(result), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    serveEmptyLists()
    return calls
  }

  async function clickSend() {
    await screen.findByText('第 1 期 簽約')
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/studio', expect.anything()))
    fireEvent.click(screen.getByRole('button', { name: '送給業主確認' }))
  }

  it('lists items left on 式 and applies the library unit and price before sending', async () => {
    const calls = stubCatalog(typed, [libraryItem])
    renderPage()
    await clickSend()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('1 項還是預設單位「式」')
    expect(alert).toHaveTextContent('項目庫：插座新增，處 × NT$ 1,500')
    expect(calls.some((call) => call.url.endsWith('/send'))).toBe(false)

    fireEvent.click(within(alert).getByRole('button', { name: '插座新增 套用項目庫' }))
    expect(screen.getByRole('alert')).toHaveTextContent('都對好了')
    expect(screen.getByText('4 處 × NT$ 1,500，國際牌')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))

    await waitFor(() => expect(calls.some((call) => call.url === '/api/quotes/4/send')).toBe(true))
    const put = calls.find((call) => call.method === 'PUT' && call.url === '/api/quotes/4')
    expect((put?.body as { items: unknown[] } | undefined)?.items[0]).toEqual(expect.objectContaining({ name: '插座新增', unit: '處', unitPrice: 1500, unitCost: 900, brandModel: '國際牌' }))
  })

  it('sends as is on request without saving changes', async () => {
    const calls = stubCatalog(typed, [libraryItem])
    renderPage()
    await clickSend()
    fireEvent.click(await screen.findByRole('button', { name: '照樣傳' }))
    await waitFor(() => expect(calls.some((call) => call.url === '/api/quotes/4/send')).toBe(true))
    expect(calls.some((call) => call.method === 'PUT')).toBe(false)
  })

  it('sends without a reminder when the library also uses 式', async () => {
    const calls = stubCatalog(typed, [{ ...libraryItem, unit: '式' }])
    renderPage()
    await clickSend()
    await waitFor(() => expect(calls.some((call) => call.url === '/api/quotes/4/send')).toBe(true))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('does not look up the library when no item is on 式', async () => {
    const calls = stubCatalog(quote, [libraryItem])
    renderPage()
    await clickSend()
    await waitFor(() => expect(calls.some((call) => call.url === '/api/quotes/4/send')).toBe(true))
    expect(calls.some((call) => call.url.startsWith('/api/catalog'))).toBe(false)
  })
})

describe('QuotePage business tax', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('adds 5% business tax to the total and saves the tax rate', async () => {
    const puts: { taxRate?: number }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        let result: unknown
        if (url === '/api/quotes/4' && init?.method === 'PUT') {
          const body = JSON.parse(String(init.body)) as { items: Quote['items']; terms: string; taxRate: number }
          puts.push(body)
          result = { ...quote, items: body.items, terms: body.terms, taxRate: body.taxRate, tax: 1500, total: 31500 }
        } else if (url.endsWith('/measurements') || url.endsWith('/link-states')) {
          result = []
        } else if (url.includes('/quotes/')) {
          result = quote
        } else {
          result = { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 }
        }
        return Promise.resolve(new Response(JSON.stringify(result), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    renderPage()
    fireEvent.click(await screen.findByRole('checkbox', { name: /加 5% 營業稅/ }))
    expect(screen.getByText('總計（含稅）')).toBeInTheDocument()
    expect(screen.getByText(/請款分期和之後的變更單也含稅/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText(/已儲存 \d\d:\d\d/)).toBeInTheDocument()
    expect(puts).toEqual([expect.objectContaining({ taxRate: 5 })])
    expect(screen.getByRole('checkbox', { name: /加 5% 營業稅/ })).toBeChecked()
  })
})

describe('QuotePage changing a sent quote into the next version', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  const first: Quote = { ...quote, status: 'sent', shareToken: 'tok1', sentAt: '2026-12-10T03:00:00Z' }
  const draft: Quote = { ...quote, id: 5, version: 2, replacesVersion: 1, replacedIds: [4] }
  const replaced: Quote = { ...first, status: 'superseded', shareToken: '', newer: { id: 5, version: 2, status: 'draft' } }

  function stubRevision(refuse = false) {
    const calls: string[] = []
    let revised = false
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
      if (init?.method === 'POST' || init?.method === 'DELETE') {
        calls.push(`${init.method} ${url}`)
        if (refuse) {
          return json({ message: '只有已傳給業主、還沒簽的報價可以改成下一版' }, 409)
        }
        revised = init.method === 'POST'
        return json(revised ? draft : first)
      }
      if (url.endsWith('/quotes/5')) {
        return json(draft)
      }
      if (url.endsWith('/quotes/4')) {
        return json(revised ? replaced : first)
      }
      return json(url.endsWith('/cases/7') ? { id: 7, name: '王宅', clientName: '王先生', areaPing: 30 } : [])
    }))
    return calls
  }

  it('opens the new draft, and dropping it goes back to the sent version', async () => {
    const calls = stubRevision()
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '改成第 2 版' }))
    expect(await screen.findByRole('heading', { name: '第 2 版報價' })).toBeInTheDocument()
    expect(screen.getByText(/業主的連結還是第 1 版，現在不能簽/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/備註與條款/), { target: { value: '改過的條款' } })

    fireEvent.click(screen.getByRole('button', { name: '不改了，維持第 1 版' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('第 1 版會恢復成等業主確認，連結照用。')
    fireEvent.click(screen.getByRole('button', { name: '不刪除' }))
    fireEvent.click(screen.getByRole('button', { name: '不改了，維持第 1 版' }))
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    expect(await screen.findByRole('heading', { name: '第 1 版報價' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: '改成第 2 版' })).toBeInTheDocument()
    expect(calls).toEqual(['POST /api/quotes/4/next-version', 'DELETE /api/quotes/5'])
    expect(localStorage.getItem('quoteDraft:5')).toBeNull()
  })

  it('stays on the page and says why when the client just signed', async () => {
    stubRevision(true)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '改成第 2 版' }))
    expect(await screen.findByText('只有已傳給業主、還沒簽的報價可以改成下一版')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '第 1 版報價' })).toBeInTheDocument()
  })

  it('shows a replaced version as history with a way to the newer one', async () => {
    stubServer(replaced)
    renderPage()
    expect(await screen.findByRole('link', { name: '繼續編輯第 2 版' })).toHaveAttribute('href', '/quotes/5?case=7')
    expect(screen.getByText('改版中')).toBeInTheDocument()
    for (const name of ['改成第 2 版', '收回來改', '送給業主確認']) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
  })

  it('no longer offers to drop a version the client has seen', async () => {
    stubServer({ ...draft, sentAt: '2026-12-11T03:00:00Z' })
    renderPage()
    expect(await screen.findByRole('button', { name: '送給業主確認' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /不改了/ })).toBeNull()
  })
})
