import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { inspiration, serveJson } from '../test/inspirations.ts'
import { stubScreenWidth } from '../test/wideScreen.ts'
import InspirationAddPage from './InspirationAddPage.tsx'
import InspirationsPage from './InspirationsPage.tsx'

const photos = [
  inspiration(3, { room: 'living', styles: ['nordic'], note: '電視牆收邊', source: '雜誌', favourite: true, proposedCases: 2, likedByCases: 1 }),
  inspiration(2, { room: 'bath', styles: ['cream'], sourceCaseId: 7, sourceCaseName: '王宅', withoutConsent: true }),
  inspiration(1),
]

function open(path = '/catalog/inspiration') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/catalog/inspiration" element={<InspirationsPage />} />
        <Route path="/catalog/inspiration/new" element={<InspirationAddPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

function serve(list = photos, limit = 1000) {
  let nextPhoto = 40
  return serveJson(({ method, url, body }) => {
    if (method === 'PUT') {
      return { ...list[0], ...(body as object) }
    }
    if (method === 'DELETE') {
      return undefined
    }
    if (url.endsWith('/inspiration-photos')) {
      return { id: ++nextPhoto }
    }
    if (method === 'POST' && url.endsWith('/inspirations')) {
      return { added: 1, duplicate: 1 }
    }
    return { photos: list, limit }
  })
}

const tiles = () => screen.getAllByRole('button', { name: /^照片 \d/ }).map((tile) => tile.getAttribute('aria-label'))

describe('InspirationsPage', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.stubGlobal('scrollTo', vi.fn())
  })
  afterEach(() => vi.unstubAllGlobals())

  it('filters by room, style and search and says when nothing fits', async () => {
    serve()
    open()
    await screen.findByText('3 張')
    fireEvent.click(screen.getByRole('button', { name: '浴室' }))
    expect(tiles()).toEqual(['照片 1，浴室、奶油風'])
    fireEvent.click(screen.getByRole('button', { name: '北歐' }))
    expect(screen.getByText('沒有符合的照片。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '浴室' }))
    fireEvent.click(screen.getByRole('button', { name: '搜尋' }))
    fireEvent.change(screen.getByLabelText('搜尋靈感圖庫'), { target: { value: '收邊' } })
    expect(tiles()).toEqual(['照片 1，客廳、北歐'])
  })

  it('invites to add photos when empty and warns when nearly full', async () => {
    serve([])
    open()
    expect(await screen.findByText('還沒有照片')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '選取' })).toBeNull()
  })

  it('shows the cap when nearly full', async () => {
    serve(photos, 3)
    open()
    expect(await screen.findByText('3 張，最多 3 張')).toBeInTheDocument()
  })

  it('opens a photo with its notes and use, edits it, and deletes only after confirming', async () => {
    const sent = serve()
    open()
    fireEvent.click(await screen.findByRole('button', { name: '照片 1，客廳、北歐' }))
    const viewer = screen.getByRole('dialog', { name: '靈感照片' })
    expect(within(viewer).getByText('提案用過 2 案，1 案的業主喜歡')).toBeInTheDocument()
    fireEvent.click(within(viewer).getByRole('button', { name: '編輯標籤' }))
    fireEvent.click(within(viewer).getByRole('button', { name: '書房' }))
    fireEvent.click(within(viewer).getByRole('button', { name: '儲存' }))
    await within(viewer).findByRole('button', { name: '編輯標籤' })
    expect(within(viewer).getByText('書房')).toBeInTheDocument()
    expect(sent.find(({ method }) => method === 'PUT')).toEqual({ method: 'PUT', url: '/api/inspirations/3', body: { room: 'study', styles: ['nordic'], note: '電視牆收邊', source: '雜誌', favourite: true } })
    fireEvent.click(within(viewer).getByRole('button', { name: '刪除' }))
    expect(within(viewer).getByText('已放進提案的照片會留著。')).toBeInTheDocument()
    expect(sent.some(({ method }) => method === 'DELETE')).toBe(false)
    fireEvent.click(within(viewer).getByRole('button', { name: '確定刪除' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('2 張')).toBeInTheDocument()
  })

  it('moves to the next photo and warns about a case without consent', async () => {
    serve()
    open('/catalog/inspiration?photo=3')
    fireEvent.click(await screen.findByRole('button', { name: '下一張' }))
    expect(await screen.findByText('這案的業主沒有同意公開照片')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '王宅' })).toHaveAttribute('href', '/cases/7')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('tags several photos together', async () => {
    const sent = serve()
    open()
    fireEvent.click(await screen.findByRole('button', { name: '選取' }))
    expect(screen.getByRole('button', { name: '加標籤' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: /^照片 2/ }))
    fireEvent.click(screen.getByRole('button', { name: /^照片 3/ }))
    fireEvent.click(screen.getByRole('button', { name: '2 張加標籤' }))
    const sheet = screen.getByRole('dialog', { name: '加標籤' })
    fireEvent.click(within(sheet).getByRole('button', { name: '儲存標籤' }))
    expect(within(sheet).getByRole('alert')).toHaveTextContent('請先選空間或風格')
    fireEvent.click(within(sheet).getByRole('button', { name: '玄關' }))
    fireEvent.click(within(sheet).getByRole('button', { name: '儲存標籤' }))
    expect(await screen.findByText('✓ 2 張加好標籤')).toBeInTheDocument()
    expect(sent.at(-1)).toEqual({ method: 'POST', url: '/api/inspiration-tags', body: { ids: [2, 1], room: 'entry', styles: [] } })
  })

  it('uploads the chosen photos, tags them together and tells which were already kept', async () => {
    const sent = serve()
    open()
    await screen.findByText('3 張')
    fireEvent.change(screen.getByLabelText('＋ 加照片'), { target: { files: [new File(['a'], 'a.jpg', { type: 'image/jpeg' }), new File(['b'], 'b.jpg', { type: 'image/jpeg' })] } })
    const save = await screen.findByRole('button', { name: '存 2 張到圖庫' })
    fireEvent.click(screen.getByRole('button', { name: '客廳' }))
    fireEvent.click(screen.getByRole('button', { name: '北歐' }))
    fireEvent.change(screen.getByLabelText(/^出處（選填）/), { target: { value: '雜誌' } })
    fireEvent.click(save)
    expect(await screen.findByText('✓ 已加 1 張，另外 1 張本來就有')).toBeInTheDocument()
    expect(sent.find(({ method, url }) => method === 'POST' && url === '/api/inspirations')?.body).toEqual({ photoIds: [41, 42], room: 'living', styles: ['nordic'], note: '', source: '雜誌' })
    fireEvent.click(screen.getByRole('button', { name: '浴室' }))
    expect(screen.getByText('1 張')).toBeInTheDocument()
  })

  it('starts with the photo tiles only, and asks for a photo again when the only one is removed', async () => {
    serve()
    open('/catalog/inspiration/new')
    const start = screen.getByRole('group', { name: '先放照片' })
    expect(within(start).getByLabelText('拍照')).toHaveAttribute('capture', 'environment')
    expect(screen.queryByRole('group', { name: '空間' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /圖庫/ })).not.toBeInTheDocument()
    fireEvent.change(within(start).getByLabelText('從相簿選'), { target: { files: [new File(['a'], 'a.jpg', { type: 'image/jpeg' })] } })
    expect(await screen.findByRole('group', { name: '空間' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '先放照片' })).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: '移除照片 1' }))
    fireEvent.click(screen.getByRole('button', { name: '存到圖庫' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('請先選照片')
    expect(screen.getByRole('group', { name: '先放照片' })).toBeInTheDocument()
  })
})

describe('InspirationsPage on a laptop', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.stubGlobal('scrollTo', vi.fn())
    vi.stubGlobal('scrollBy', vi.fn())
    stubScreenWidth(1280)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('shows a photo beside the board, moves with the arrows and closes with Esc', async () => {
    serve()
    open()
    const first = await screen.findByRole('button', { name: '照片 1，客廳、北歐' })
    fireEvent.click(first)
    const panel = () => within(screen.getByRole('region', { name: /照片/ }))
    expect(panel().getByText('電視牆收邊')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    expect(panel().queryByText('電視牆收邊')).toBeNull()
    expect(screen.getByRole('button', { name: '照片 2，浴室、奶油風' })).toHaveAttribute('aria-current', 'true')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('button', { name: '放大' })).toBeNull()
  })

  it('enlarges the photo to the whole screen and comes back beside the board', async () => {
    serve()
    open()
    fireEvent.click(await screen.findByRole('button', { name: '照片 1，客廳、北歐' }))
    fireEvent.click(screen.getByRole('button', { name: '放大' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '關閉' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: '放大' })).toBeInTheDocument()
  })
})
