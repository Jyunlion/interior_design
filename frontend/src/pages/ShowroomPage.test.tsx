import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Selection, Showroom } from '../api/types.ts'
import { stubLocks } from '../test/locks.ts'
import ShowroomPage from './ShowroomPage.tsx'

const option = (value: Partial<Selection>) => ({ id: 1, caseId: 7, location: '客浴', item: '壁磚', spec: 'KT-1', status: 'draft', photoIds: [], ...value }) as Selection
const room: Showroom = { caseName: '林宅', clientName: '林小姐', day: '2026-12-26', trip: null, selections: [option({})], vendors: ['冠軍'], samples: [] }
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
        return Promise.resolve(answer({}))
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

  it('封存、讀不到，各有各的話', async () => {
    stub({ ...room, archived: true })
    open(85)
    expect(await screen.findByText(/已經封存/)).toBeInTheDocument()
    stub({ error: '壞了' }, 500)
    open(86)
    expect(await screen.findByText(/清單讀不到/)).toBeInTheDocument()
  })
})
