import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Selection, Showroom } from '../api/types.ts'
import { stubLocks } from '../test/locks.ts'
import ShowroomPage from './ShowroomPage.tsx'

const option = (value: Partial<Selection>) => ({ id: 1, caseId: 7, location: '客浴', item: '壁磚', spec: 'KT-1', status: 'draft', photoIds: [], createdAt: '2026-12-26T01:00:00Z', ...value }) as Selection
const room: Showroom = { caseName: '林宅', clientName: '林小姐', day: '2026-12-26', trip: null, selections: [option({})], ordered: [], vendors: ['冠軍'], samples: [] }
const trip = { day: '2026-12-26', stops: ['冠軍'], items: [{ location: '客浴', item: '壁磚', stop: '冠軍' }] }

function answer(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function stub(first: Showroom | { error: string }, status = 200) {
  const sent: { path: string; body: unknown }[] = []
  let shown = first
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method && init.method !== 'GET') {
        const body = init.body ? JSON.parse(String(init.body)) : null
        sent.push({ path: `${init.method} ${url}`, body })
        if (url.endsWith('/showroom-trip')) {
          shown = { ...(shown as Showroom), trip: body }
        }
        return Promise.resolve(answer(url.endsWith('/selections-link') ? { token: 'tok' } : {}))
      }
      return Promise.resolve(url.endsWith('/showroom-trip') ? answer(shown, status) : answer([]))
    }),
  )
  return sent
}

function open(caseId: number, search = '') {
  const router = createMemoryRouter([{ path: '/cases/:caseId/showroom', element: <ShowroomPage /> }], { initialEntries: [`/cases/${caseId}/showroom${search}`] })
  return render(<RouterProvider router={router} />)
}

describe('ShowroomPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-26T02:00:00Z'))
    stubLocks()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    localStorage.clear()
  })

  it('排好店家和要挑的，按開始就看到清單', async () => {
    const sent = stub(room)
    open(81)
    fireEvent.click(await screen.findByRole('button', { name: '＋ 冠軍' }))
    fireEvent.click(screen.getByText('＋ 加清單上沒有的'))
    fireEvent.change(screen.getByLabelText('位置'), { target: { value: '主臥' } })
    fireEvent.click(screen.getByRole('button', { name: '木地板' }))
    fireEvent.click(screen.getByRole('button', { name: '加這一項' }))
    fireEvent.click(screen.getByRole('button', { name: /^開始挑/ }))
    expect(await screen.findByText(/^還差 2 項：/)).toBeInTheDocument()
    expect(sent[0]).toEqual({ path: 'PUT /api/cases/81/showroom-trip', body: { ...trip, items: [...trip.items, { location: '主臥', item: '木地板', stop: '冠軍' }] } })
    expect(within(screen.getByRole('region', { name: '冠軍' })).getByLabelText('拍：主臥・木地板')).toBeInTheDocument()
  })

  it('按開始挑或存好改過的，都從清單最上面開始；重新讀清單不會跳', async () => {
    const scrolled = vi.fn()
    vi.stubGlobal('scrollTo', scrolled)
    stub(room)
    open(89)
    fireEvent.click(await screen.findByRole('button', { name: /^開始挑/ }))
    expect(await screen.findByRole('button', { name: '候選傳給業主' })).toBeInTheDocument()
    expect(scrolled).toHaveBeenCalledExactlyOnceWith(0, 0)
    fireEvent.click(screen.getByRole('link', { name: '改這趟' }))
    fireEvent.click(await screen.findByRole('button', { name: /^開始挑/ }))
    expect(await screen.findByRole('button', { name: '候選傳給業主' })).toBeInTheDocument()
    await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(3))
    fireEvent(document, new Event('visibilitychange'))
    await waitFor(() => expect(screen.getByRole('button', { name: '候選傳給業主' })).toBeInTheDocument())
    expect(scrolled).toHaveBeenCalledTimes(3)
  })

  it('一項都沒選就先說', async () => {
    const sent = stub(room)
    open(82)
    fireEvent.click(await screen.findByRole('button', { name: /客浴・壁磚/ }))
    fireEvent.click(screen.getByRole('button', { name: /^開始挑/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('至少選一項這趟要挑的')
    expect(sent).toEqual([])
  })

  it('只拍了標籤的，之後照著補型號和標價', async () => {
    const sent = stub({ ...room, trip, selections: [option({ spec: '型號見照片' }), option({ id: 2 })] })
    open(83)
    fireEvent.click(await screen.findByRole('button', { name: /^補型號/ }))
    const form = screen.getByRole('form', { name: /補標籤/ })
    fireEvent.change(within(form).getByLabelText('型號'), { target: { value: 'KT-6012' } })
    fireEvent.change(within(form).getByLabelText('標價（NT$）'), { target: { value: '320' } })
    fireEvent.click(within(form).getByRole('button', { name: '片' }))
    fireEvent.click(within(form).getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(sent).toEqual([{ path: 'PUT /api/selections/1/seen', body: { spec: 'KT-6012', vendor: '', price: 320, unit: '片' } }]))
  })

  it('業主說就這個，走當面選定', async () => {
    const sent = stub({ ...room, trip })
    open(84)
    fireEvent.click(await screen.findByRole('button', { name: /^就這個，業主當面選定/ }))
    await waitFor(() => expect(sent[0]?.path).toMatch(/\/selections\/1\//))
  })

  it('傳給業主的連結只列這趟挑的，沒寫價差先提醒、不擋', async () => {
    const sent = stub({ ...room, trip: { ...trip, items: [...trip.items, { location: '主臥', item: '木地板', stop: '' }] }, selections: [option({}), option({ id: 2 }), option({ id: 5, location: '主臥', item: '木地板', createdAt: '2026-12-01T01:00:00Z' }), option({ id: 6, location: '客廳', item: '檯面' })] })
    open(87)
    fireEvent.click(await screen.findByRole('button', { name: '候選傳給業主' }))
    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    const text = decodeURIComponent(line.getAttribute('href')!)
    expect(text).toContain('・客浴・壁磚 2 款')
    expect(text).toContain('/s/tok#picks-1.2')
    expect(text).not.toMatch(/木地板|檯面/)
    expect(screen.getByText('這趟沒拍新的，這次不傳：主臥・木地板')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '補價差：客浴・壁磚' })).toHaveAttribute('href', '/cases/87?tab=selections#selection-1')
    fireEvent.click(line)
    await waitFor(() => expect(sent.at(-1)).toEqual({ path: 'POST /api/cases/87/selections-asked', body: { selectionIds: [1, 2] } }))
  })

  it('業主剛回的已經訂料，現場就看得到', async () => {
    stub({ ...room, trip, selections: [option({ status: 'confirmed', confirmedAt: '2026-12-26T01:30:00Z' })], ordered: [{ selectionId: 1, orderedFrom: '冠軍' }] })
    open(88)
    expect(await screen.findByText('這款已經訂料了（冠軍），業主想換要先問廠商')).toBeInTheDocument()
  })

  it('封存、讀不到，各有各的話', async () => {
    stub({ ...room, archived: true })
    open(85)
    expect(await screen.findByText(/已經封存/)).toBeInTheDocument()
    stub({ error: '壞了' }, 500)
    open(86)
    expect(await screen.findByText(/清單讀不到/)).toBeInTheDocument()
  })
})
