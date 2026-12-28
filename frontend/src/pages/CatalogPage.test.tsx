import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CatalogItem } from '../api/types.ts'
import { openQuote, priceCheck } from '../test/priceCheck.ts'
import { stubScreenWidth } from '../test/wideScreen.ts'
import CatalogPage from './CatalogPage.tsx'

const ceiling: CatalogItem = { id: 1, trade: '木作', name: '平釘天花板', unit: '坪', unitPrice: 3800, brandModel: '', unitCost: 0, useCount: 3 }

function jsonResponse(body: unknown, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function renderPage() {
  render(
    <MemoryRouter>
      <CatalogPage />
    </MemoryRouter>,
  )
}

describe('CatalogPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('adds a new item with a price', async () => {
    const stored: CatalogItem[] = []
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body))
        expect(body).toEqual({ trade: '油漆', name: '全室乳膠漆', unit: '坪', unitPrice: 1200, brandModel: '', unitCost: 900 })
        stored.push({ ...body, id: 2, useCount: 0 })
        return Promise.resolve(jsonResponse(stored[0], 201))
      }
      return Promise.resolve(jsonResponse(String(input).includes('/catalog') ? [...stored] : []))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: '＋ 新增項目' }))
    fireEvent.change(screen.getByLabelText('工種'), { target: { value: '油漆' } })
    fireEvent.change(screen.getByLabelText('單位'), { target: { value: '坪' } })
    fireEvent.change(screen.getByLabelText('項目名稱'), { target: { value: '全室乳膠漆' } })
    fireEvent.change(screen.getByLabelText('單價（NT$）'), { target: { value: '1,2x0' } })
    expect(screen.getByRole('alert').textContent).toContain('整數金額')
    expect((screen.getByRole('button', { name: '加入項目庫' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('單價（NT$）'), { target: { value: '1,200' } })
    fireEvent.change(screen.getByLabelText('成本單價（選填，只有你看得到）'), { target: { value: '900' } })
    fireEvent.click(screen.getByRole('button', { name: '加入項目庫' }))
    expect(await screen.findByText('全室乳膠漆')).toBeTruthy()
  })

  it('keeps an item added while the first list is still loading', async () => {
    let releaseList = () => {}
    const listHeld = new Promise<void>((resolve) => {
      releaseList = resolve
    })
    const requested: string[] = []
    const stored: CatalogItem[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        requested.push(url)
        if (init?.method === 'POST') {
          stored.push({ ...JSON.parse(String(init.body)), id: 2, useCount: 0 })
          return jsonResponse(stored[0], 201)
        }
        if (url.startsWith('/api/catalog')) {
          const listed = [...stored]
          if (listed.length === 0) {
            await listHeld
          }
          return jsonResponse(listed)
        }
        return jsonResponse([])
      }),
    )
    renderPage()
    await waitFor(() => expect(requested).toContain('/api/catalog?all=true'))
    fireEvent.click(screen.getByRole('button', { name: '＋ 新增項目' }))
    fireEvent.change(screen.getByLabelText('工種'), { target: { value: '油漆' } })
    fireEvent.change(screen.getByLabelText('單位'), { target: { value: '坪' } })
    fireEvent.change(screen.getByLabelText('項目名稱'), { target: { value: '全室乳膠漆' } })
    fireEvent.change(screen.getByLabelText('單價（NT$）'), { target: { value: '1200' } })
    fireEvent.click(screen.getByRole('button', { name: '加入項目庫' }))
    expect(await screen.findByText('全室乳膠漆')).toBeInTheDocument()
    releaseList()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.getByText('全室乳膠漆')).toBeInTheDocument()
  })

  it('updates a price and deletes only after confirming', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/quote-bundles')) {
        return Promise.resolve(jsonResponse([]))
      }
      if (String(input).endsWith('/price-check')) {
        return Promise.resolve(jsonResponse(priceCheck()))
      }
      if (init?.method === 'PUT') {
        return Promise.resolve(jsonResponse({ ...JSON.parse(String(init.body)), id: 1, useCount: 3 }))
      }
      if (init?.method === 'DELETE') {
        return Promise.resolve(jsonResponse(null, 204))
      }
      return Promise.resolve(jsonResponse([ceiling]))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /^編輯 平釘天花板/ }))
    fireEvent.change(screen.getByLabelText('單價（NT$）'), { target: { value: '4200' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    const row = (await screen.findByText('平釘天花板')).closest('li') as HTMLElement
    expect(await within(row).findByText(/4,200/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^編輯 平釘天花板/ }))
    fireEvent.click(screen.getByRole('button', { name: '從項目庫刪除' }))
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    await screen.findByText(/項目庫還是空的/)
  })

  it('views, renames and deletes a quote bundle', async () => {
    const bundle = {
      id: 5,
      name: '浴室翻新',
      total: 25000,
      updatedAt: '2026-12-11T00:00:00Z',
      items: [
        { trade: '拆除', name: '浴室拆除', unit: '式', quantityMilli: 1000, unitPrice: 18000, brandModel: '', note: '' },
        { trade: '泥作', name: '壁磚', unit: '坪', quantityMilli: 2000, unitPrice: 3500, brandModel: '冠軍', note: '' },
      ],
    }
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).includes('/quote-bundles')) {
        return Promise.resolve(jsonResponse([]))
      }
      if (String(input).endsWith('/price-check')) {
        return Promise.resolve(jsonResponse(priceCheck()))
      }
      if (init?.method === 'PUT') {
        return Promise.resolve(jsonResponse({ ...bundle, ...JSON.parse(String(init.body)) }))
      }
      if (init?.method === 'DELETE') {
        return Promise.resolve(jsonResponse(null, 204))
      }
      return Promise.resolve(jsonResponse([bundle]))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    fireEvent.click(await screen.findByText('報價套組（1）'))
    fireEvent.click(screen.getByRole('button', { name: /浴室翻新/ }))
    expect(screen.getByText('2 坪 × NT$ 3,500')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('套組名稱'), { target: { value: '浴室全室翻新' } })
    fireEvent.click(screen.getByRole('button', { name: '改名' }))
    expect(await screen.findByText('浴室全室翻新')).toBeTruthy()
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({ name: '浴室全室翻新' })

    fireEvent.click(screen.getByRole('button', { name: '刪除套組' }))
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    expect(await screen.findByText('報價套組（0）')).toBeTruthy()
  })

  it('offers the starter items when the library is empty and later only fills gaps', async () => {
    let stocked = false
    const starter: CatalogItem = { id: 5, trade: '拆除', name: '地坪磁磚打除', unit: '坪', unitPrice: 0, brandModel: '', unitCost: 0, useCount: 0 }
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST' && String(input).includes('/catalog/starter')) {
        const added = stocked ? 0 : 48
        stocked = true
        return Promise.resolve(jsonResponse({ added }))
      }
      return Promise.resolve(jsonResponse(String(input).includes('/catalog') && stocked ? [starter] : []))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /加入常用項目範本/ }))
    expect(await screen.findByText(/已加入 48 項常用項目/)).toBeInTheDocument()
    expect(await screen.findByText('地坪磁磚打除')).toBeInTheDocument()
    expect(screen.getByText('未定價')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /加入常用項目範本/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '補上常用項目範本（只加沒有的）' }))
    expect(await screen.findByText('常用項目範本都已經在項目庫裡了。')).toBeInTheDocument()
  })

  it('filters unpriced items and deletes the unused ones after confirming', async () => {
    const used: CatalogItem = { id: 6, trade: '清潔', name: '細清', unit: '式', unitPrice: 0, brandModel: '', unitCost: 0, useCount: 2 }
    const starters: CatalogItem[] = [
      { id: 7, trade: '拆除', name: '地坪磁磚打除', unit: '坪', unitPrice: 0, brandModel: '', unitCost: 0, useCount: 0 },
      { id: 8, trade: '保護', name: '門框保護', unit: '樘', unitPrice: 0, brandModel: '', unitCost: 0, useCount: 0 },
    ]
    let stored = [ceiling, used, ...starters]
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'DELETE' && String(input) === '/api/catalog/unpriced') {
        stored = [ceiling, used]
        return Promise.resolve(jsonResponse({ deleted: 2 }))
      }
      return Promise.resolve(jsonResponse(String(input).startsWith('/api/catalog') ? stored : []))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    const chip = await screen.findByRole('button', { name: '未定價（3）' })
    expect(screen.getByText('平釘天花板')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '刪除這些未定價項目' })).toBeNull()

    fireEvent.click(chip)
    expect(chip).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText('平釘天花板')).toBeNull()
    expect(screen.getByText('門框保護')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '刪除這些未定價項目' }))
    expect(screen.getByText(/刪除 2 個還沒用過的未定價項目？用過的 1 項會保留。/)).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))

    expect(await screen.findByText('已刪除 2 個未定價項目')).toBeInTheDocument()
    expect(screen.getByText('平釘天花板')).toBeInTheDocument()
    expect(screen.getByText('細清')).toBeInTheDocument()
    expect(screen.queryByText('門框保護')).toBeNull()
    expect(screen.getByRole('button', { name: '未定價（1）' })).toHaveAttribute('aria-pressed', 'false')
  })

  function showLibrary() {
    const many = Array.from({ length: 14 }, (_, index): CatalogItem => ({ id: 100 + index, trade: index % 2 ? '油漆工程' : '油漆', name: `油漆項目 ${index}`, unit: '坪', unitPrice: 1000 + index, brandModel: index === 3 ? '得利 A920' : '', unitCost: 0, useCount: 0 }))
    const used: CatalogItem[] = [
      { ...ceiling, lastUsedAt: '2026-12-01T00:00:00Z' },
      { id: 2, trade: '拆除', name: '浴室拆除', unit: '式', unitPrice: 18000, brandModel: '', unitCost: 0, useCount: 9, lastUsedAt: '2026-12-20T00:00:00Z' },
    ]
    const listed = [...used, ...many]
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      Promise.resolve(jsonResponse(String(input).endsWith('/price-check') ? priceCheck({ open: [openQuote()] }) : init?.method === 'PUT' ? { ...JSON.parse(String(init.body)), id: 1, useCount: 3, lastUsedAt: used[0].lastUsedAt } : String(input).startsWith('/api/catalog') ? listed : [])),
    )
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    return fetchMock
  }

  it('starts with what was used last and keeps every trade folded with its count, in site order', async () => {
    showLibrary()
    const recent = await screen.findByRole('region', { name: '最近用過' })
    expect(within(recent).getAllByRole('button').map((row) => row.querySelector('.catalog-row__name')?.textContent)).toEqual(['編輯 浴室拆除', '編輯 平釘天花板'])
    const trades = within(screen.getByRole('region', { name: '項目分類' }))
    expect(trades.getAllByRole('button').map((row) => row.textContent)).toEqual(['拆除1 項', '木作1 項', '油漆14 項'])
    fireEvent.click(trades.getByRole('button', { name: /油漆/ }))
    expect(trades.getByRole('button', { name: /油漆 *14/ })).toHaveAttribute('aria-expanded', 'true')
    expect(trades.getByText('油漆項目 13')).toBeInTheDocument()
    fireEvent.click(trades.getByRole('button', { name: /油漆 *14/ }))
    expect(trades.queryByText('油漆項目 13')).toBeNull()
  })

  it('finds an item at once by trade, name and brand without asking the server again', async () => {
    const fetchMock = showLibrary()
    await screen.findByRole('region', { name: '最近用過' })
    await waitFor(() => expect(fetchMock.mock.calls.map(([input]) => String(input))).toContain('/api/catalog/price-adjust'))
    const read = fetchMock.mock.calls.map(([input]) => String(input))
    fireEvent.change(screen.getByLabelText('搜尋項目庫'), { target: { value: '油漆 a920' } })
    expect(screen.getByRole('button', { name: /^編輯 油漆項目 3/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^編輯 油漆項目 2/ })).toBeNull()
    fireEvent.change(screen.getByLabelText('搜尋項目庫'), { target: { value: '沒有這項' } })
    expect(screen.getByText('找不到「沒有這項」。')).toBeInTheDocument()
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual(read)
  })

  it('says it saved on the row that was opened and gives the focus back to it', async () => {
    showLibrary()
    const recent = within(await screen.findByRole('region', { name: '最近用過' }))
    fireEvent.click(recent.getByRole('button', { name: /^編輯 平釘天花板/ }))
    const sheet = within(screen.getByRole('dialog', { name: '編輯項目' }))
    fireEvent.change(sheet.getByLabelText('單價（NT$）'), { target: { value: '4200' } })
    fireEvent.click(sheet.getByRole('button', { name: '儲存' }))
    expect(await recent.findByRole('status')).toHaveTextContent('已儲存')
    expect(recent.getByRole('button', { name: /^編輯 平釘天花板/ })).toHaveFocus()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await screen.findByText('還沒簽的 1 份報價用到這些項目')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '看報價' })).toHaveAttribute('href', '/catalog/price-check')
    fireEvent.click(screen.getByRole('button', { name: '先不管調價' }))
    expect(screen.queryByText('還沒簽的 1 份報價用到這些項目')).toBeNull()
  })

  it('only says saved when no quote is affected, and asks nothing when no price moved', async () => {
    const asked: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/price-check')) {
          asked.push(JSON.parse(String(init?.body)))
          return Promise.resolve(jsonResponse(priceCheck()))
        }
        return Promise.resolve(jsonResponse(init?.method === 'PUT' ? { ...ceiling, ...JSON.parse(String(init.body)) } : url.startsWith('/api/catalog') ? [ceiling] : []))
      }),
    )
    renderPage()
    for (const [label, value] of [['品牌型號（選填）', '永新'], ['單價（NT$）', '4200']]) {
      fireEvent.click(await screen.findByRole('button', { name: /^編輯 平釘天花板/ }))
      const sheet = within(screen.getByRole('dialog', { name: '編輯項目' }))
      fireEvent.change(sheet.getByLabelText(label), { target: { value } })
      fireEvent.click(sheet.getByRole('button', { name: '儲存' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    }
    await waitFor(() => expect(asked).toEqual([{ items: [{ id: 1, price: 3800, cost: 0 }] }]))
    expect(screen.getByText(/已儲存/)).toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: '調價之後' })).toBeNull()
  })
})

describe('CatalogPage on a laptop', () => {
  const paint: CatalogItem = { id: 2, trade: '油漆', name: '乳膠漆', unit: '坪', unitPrice: 0, brandModel: '得利', unitCost: 400, useCount: 0 }

  function serve() {
    const stored = [ceiling, paint]
    const sent: { url: string; body: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          const body = JSON.parse(String(init.body))
          const id = Number(String(input).split('/').at(-1))
          sent.push({ url: String(input), body })
          const at = stored.findIndex((item) => item.id === id)
          stored[at] = { ...stored[at], ...body }
          return Promise.resolve(jsonResponse(stored[at]))
        }
        if (String(input).endsWith('/price-check')) {
          return Promise.resolve(jsonResponse(priceCheck()))
        }
        return Promise.resolve(jsonResponse(String(input).includes('/catalog') ? [...stored] : []))
      }),
    )
    return sent
  }

  beforeEach(() => stubScreenWidth(1280))
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  const cell = (name: string) => screen.findByRole('textbox', { name })
  const leaveRow = (input: HTMLElement) => fireEvent.blur(input, { relatedTarget: null })

  it('saves a price typed in the list and takes it back', async () => {
    const sent = serve()
    renderPage()
    const price = await cell('平釘天花板，單價')
    fireEvent.focus(price)
    fireEvent.change(price, { target: { value: '4,200' } })
    leaveRow(price)
    fireEvent.click(await screen.findByRole('button', { name: '復原' }))
    expect(await screen.findByText('「平釘天花板」已改回原來的內容')).toBeInTheDocument()
    expect(sent.map(({ body }) => body)).toEqual([4200, 3800].map((unitPrice) => ({ trade: '木作', name: '平釘天花板', unit: '坪', unitPrice, brandModel: '', unitCost: 0 })))
  })

  it('goes down the price column with Enter and gives back what was typed with Esc', async () => {
    const sent = serve()
    renderPage()
    const price = await cell('平釘天花板，單價')
    price.focus()
    fireEvent.change(price, { target: { value: '9' } })
    fireEvent.keyDown(price, { key: 'Escape' })
    fireEvent.keyDown(price, { key: 'Enter' })
    expect(await cell('乳膠漆，單價')).toHaveFocus()
    expect(sent).toEqual([])
  })

  it('keeps a row that cannot be saved in sight, with the reason, when the filter changes', async () => {
    const sent = serve()
    renderPage()
    const name = await cell('平釘天花板，項目')
    fireEvent.focus(name)
    fireEvent.change(name, { target: { value: '' } })
    leaveRow(name)
    expect(await screen.findByRole('alert')).toHaveTextContent('還沒存：請填項目名稱')
    fireEvent.click(screen.getByRole('button', { name: /^油漆/ }))
    expect(screen.getByRole('alert')).toHaveTextContent('還沒存：請填項目名稱')
    expect(sent).toEqual([])
  })

  it('narrows to one trade or to what has no price, and shows cost only on request', async () => {
    serve()
    renderPage()
    await cell('平釘天花板，單價')
    expect(screen.queryByRole('textbox', { name: '乳膠漆，成本單價' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '成本' }))
    expect(screen.getByRole('textbox', { name: '乳膠漆，成本單價' })).toHaveValue('400')
    fireEvent.click(screen.getByRole('button', { name: /^木作/ }))
    expect(screen.queryByRole('textbox', { name: '乳膠漆，項目' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^未定價/ }))
    expect(screen.getByRole('textbox', { name: '乳膠漆，項目' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: '平釘天花板，項目' })).toBeNull()
  })

  it('opens the whole item to edit or delete it', async () => {
    serve()
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '編輯或刪除 乳膠漆' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
