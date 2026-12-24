import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DrawingPlan, PlanPin, PlanPinInput } from '../api/types.ts'
import DrawingPinsPage from './DrawingPinsPage.tsx'

let plan: DrawingPlan
let sent: { method: string; path: string; body: unknown }[]

function answer(method: string, path: string, body: unknown): DrawingPlan {
  if (method === 'POST' && path.endsWith('/pins')) {
    const { itemId, ...input } = body as PlanPinInput
    const added: PlanPin = { id: 100 + plan.marks.length, number: plan.marks.length + 1, itemId: itemId || undefined, ...input }
    plan = { ...plan, marks: [...plan.marks, added] }
  } else if (method === 'PUT') {
    plan = { ...plan, marks: plan.marks.map((mark) => (path.endsWith(`/${mark.id}`) ? { ...mark, ...(body as Partial<PlanPin>) } : mark)) }
  } else if (method === 'DELETE') {
    plan = { ...plan, marks: plan.marks.filter((mark) => !path.endsWith(`/${mark.id}`)) }
  } else if (method === 'POST' && path.endsWith('/punch-items')) {
    const { location, description } = body as { location: string; description: string }
    plan = { ...plan, items: [...plan.items, { kind: 'punch', id: 55, space: location, title: description }] }
    return { id: 55 } as unknown as DrawingPlan
  } else if (path.endsWith('/needs')) {
    return { needs: [] } as unknown as DrawingPlan
  } else if (/\/cases\/5\/(measurements|punch-items|schedule)$/.test(path)) {
    return [] as unknown as DrawingPlan
  } else if (path.endsWith('/pins-checked')) {
    plan = { ...plan, unchecked: false }
  }
  return plan
}

beforeEach(() => {
  sent = []
  plan = {
    documentId: 31, groupId: 30, title: '水電配置圖', version: 2, pins: 0, contentType: 'image/png', image: 'original', page: 0, signed: false, marks: [], elsewhere: [],
    drawings: [{ documentId: 31, groupId: 30, title: '水電配置圖', version: 2, pins: 0 }],
    items: [
      { kind: 'outlet', id: 1, space: '客廳', title: '雙插 ×2', detail: '電視・離地 30 cm' },
      { kind: 'outlet', id: 2, space: '廚房', title: '專用迴路 ×1' },
      { kind: 'selection', id: 7, space: '主浴', title: '龍頭', options: [7, 8] },
    ],
  }
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined
    if (method !== 'GET') {
      sent.push({ method, path: url, body })
    }
    return Promise.resolve(new Response(JSON.stringify(answer(method, url, body)), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  })
})

afterEach(() => vi.unstubAllGlobals())

function open(query = '') {
  return render(
    <MemoryRouter initialEntries={[`/cases/5/drawings/30/pins${query}`]}>
      <Routes>
        <Route path="/cases/:caseId/drawings/:groupId/pins" element={<DrawingPinsPage />} />
        <Route path="*" element={<p>別頁</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

it('places an outlet without touching the drawing, then offers the next one', async () => {
  open()
  fireEvent.click(await screen.findByRole('button', { name: '標位置' }))
  fireEvent.click(screen.getByRole('button', { name: '放在畫面中間' }))
  const choices = await screen.findByRole('region', { name: '這裡是什麼' })
  fireEvent.click(within(choices).getByRole('button', { name: /客廳 雙插/ }))

  const card = await screen.findByRole('region', { name: '1 號圖釘' })
  expect(card).toHaveTextContent('電視・離地 30 cm')
  expect(sent).toEqual([{ method: 'POST', path: '/api/documents/31/pins', body: { kind: 'outlet', itemId: 1, note: '', x: 0.5, y: 0.5 } }])

  fireEvent.click(within(card).getByRole('button', { name: '接著標「廚房 專用迴路 ×1」' }))
  expect(screen.getByRole('status')).toHaveTextContent('廚房 專用迴路 ×1點一下圖上的位置')
})

it('moves a pin with the arrow keys and takes it off without touching the item', async () => {
  plan.marks = [{ id: 9, number: 4, kind: 'outlet', itemId: 1, x: 0.5, y: 0.5 }]
  open('?pin=9')
  const card = await screen.findByRole('region', { name: '4 號圖釘' })
  expect(within(card).getByRole('link', { name: '看插座' })).toHaveAttribute('href', '/cases/5/outlets?item=1')
  fireEvent.click(within(card).getByRole('button', { name: '移動' }))
  fireEvent.keyDown(screen.getByRole('application'), { key: 'ArrowRight' })
  fireEvent.click(screen.getByRole('button', { name: '存這個位置' }))
  await waitFor(() => expect(sent[0]).toMatchObject({ method: 'PUT', path: '/api/plan-pins/9' }))
  expect((sent[0].body as PlanPin).x).toBeGreaterThan(0.5)

  fireEvent.click(await screen.findByRole('button', { name: '拿掉' }))
  expect(screen.getByRole('alertdialog')).toHaveTextContent('只拿掉圖釘，插座不會刪除。')
  fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
  await waitFor(() => expect(sent.at(-1)).toMatchObject({ method: 'DELETE', path: '/api/plan-pins/9' }))
  expect(await screen.findByRole('button', { name: '清單・還沒標 3' })).toBeInTheDocument()
})

it('lists what is on the drawing and what still has no place', async () => {
  plan.marks = [{ id: 9, number: 4, kind: 'outlet', itemId: 1, x: 0.5, y: 0.5 }, { id: 10, number: 5, kind: 'note', note: '樑下 238', x: 0.2, y: 0.5 }]
  open()
  fireEvent.click(await screen.findByRole('button', { name: '清單・還沒標 2' }))
  const list = screen.getByRole('region', { name: '圖釘清單' })
  expect(within(list).getByRole('button', { name: /^5 號 備註\s*樑下 238$/ })).toBeInTheDocument()
  fireEvent.click(within(list).getByRole('button', { name: /龍頭/ }))
  expect(screen.getByRole('status')).toHaveTextContent('主浴 龍頭')
})

it('hides a kind on the drawing with its layer button', async () => {
  plan.marks = [{ id: 9, number: 1, kind: 'outlet', itemId: 1, x: 0.5, y: 0.5 }, { id: 10, number: 2, kind: 'note', note: '樑下 238', x: 0.2, y: 0.5 }]
  open()
  const layer = await screen.findByRole('button', { name: '備註 1' })
  expect(layer).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(layer)
  expect(layer).toHaveAttribute('aria-pressed', 'false')
})

it('asks once to check the pins after a new version', async () => {
  plan.marks = [{ id: 9, number: 1, kind: 'outlet', itemId: 1, x: 0.5, y: 0.5 }]
  plan.unchecked = true
  open()
  fireEvent.click(await screen.findByRole('button', { name: '位置都對' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: '位置都對' })).toBeNull())
  expect(sent[0].path).toBe('/api/documents/31/pins-checked')
})

it('starts from a selection row, also when it is not the first option of its place', async () => {
  open('?item=selection-8')
  expect(await screen.findByRole('status')).toHaveTextContent('主浴 龍頭')
})

it('records a new defect where it was found and places it right there', async () => {
  open()
  fireEvent.click(await screen.findByRole('button', { name: '標位置' }))
  fireEvent.click(screen.getByRole('button', { name: '放在畫面中間' }))
  fireEvent.click(await screen.findByRole('button', { name: '缺失' }))
  fireEvent.click(await screen.findByRole('button', { name: '＋ 記新缺失' }))
  fireEvent.click(await screen.findByRole('button', { name: '主臥' }))
  fireEvent.change(screen.getByLabelText('缺失說明'), { target: { value: '牆面刮痕' } })
  fireEvent.click(screen.getByRole('button', { name: '記下並標在這裡' }))
  expect(await screen.findByRole('region', { name: '1 號圖釘' })).toHaveTextContent('主臥')
  expect(sent.map(({ path }) => path)).toEqual(['/api/cases/5/punch-items', '/api/documents/31/pins'])
  expect(sent[1].body).toMatchObject({ kind: 'punch', itemId: 55, x: 0.5, y: 0.5 })
})

it('tells the server once that placing is over when the designer leaves', async () => {
  const { unmount } = open('?item=outlet-1')
  fireEvent.click(await screen.findByRole('button', { name: '放在畫面中間' }))
  fireEvent.click(screen.getByRole('button', { name: '標在這裡' }))
  await screen.findByRole('region', { name: '1 號圖釘' })
  unmount()
  await waitFor(() => expect(sent.map(({ path }) => path)).toEqual(['/api/documents/31/pins', '/api/documents/31/pins-finished']))
})

it('shows the numbers the client sees when they differ', async () => {
  plan.marks = [{ id: 9, number: 1, kind: 'note', note: '樑下 238', x: 0.2, y: 0.5 }, { id: 10, number: 2, kind: 'outlet', itemId: 1, x: 0.5, y: 0.5 }]
  plan.viewers = [{ pinIds: [10] }]
  open('?pin=10')
  expect(await screen.findByRole('region', { name: '2 號圖釘' })).toHaveTextContent('業主看到的是 1 號')
  fireEvent.click(screen.getByRole('button', { name: '關閉' }))
  fireEvent.click(screen.getByRole('button', { name: /^清單/ }))
  fireEvent.click(screen.getByRole('button', { name: '業主看到的' }))
  expect(screen.getByRole('region', { name: '圖釘清單' })).toHaveTextContent('1 號 插座')
  expect(screen.queryByText('樑下 238')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '回到我的' }))
  expect(screen.getByRole('region', { name: '圖釘清單' })).toHaveTextContent('樑下 238')
})

it('says which page of a long PDF is shown and lets another one take its place', async () => {
  plan = { ...plan, contentType: 'application/pdf', image: 'k', page: 1, pages: 4 }
  open()
  expect(await screen.findByText('這份 PDF 的第 1／4 頁')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '換一頁' }))
  expect(screen.queryByText('這份 PDF 的第 1／4 頁')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '取消' }))
  expect(screen.getByText('這份 PDF 的第 1／4 頁')).toBeInTheDocument()
})
