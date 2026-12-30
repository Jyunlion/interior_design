import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PunchItem, PunchRoom, QuickRecordInput } from '../api/types.ts'
import GuardedRouter from '../components/GuardedRouter.tsx'
import UnsavedEdits from '../components/UnsavedEdits.tsx'
import { dropQuickDraft, listQuickDrafts } from '../lib/quickDrafts.ts'
import { clearQuickNotices, quickNotices, sendWaitingDrafts } from '../lib/quickSend.ts'
import { rememberSignedIn } from '../lib/sessionHint.ts'
import { stubLocks } from '../test/locks.ts'
import PunchWalkPages from './PunchWalkPages.tsx'

const item = (id: number, patch: Partial<PunchItem> = {}): PunchItem => ({ id, caseId: 1, location: '客廳', description: '漏漆', trade: '油漆', status: 'open', createdAt: '2026-01-01T00:00:00Z', fixedAt: null, photoIds: [id + 100], ...patch })
const reported = (id: number, patch: Partial<PunchItem> = {}) => item(id, { fixReport: { by: '阿明', note: '補好了', at: '2026-01-02T00:00:00Z', photoIds: [id + 200] }, ...patch })
const room = (name: string, itemIds: number[] = []): PunchRoom => ({ name, kind: 'room', itemIds, clearedAt: null })

let records: QuickRecordInput[]
let items: PunchItem[]
let rooms: PunchRoom[]
let refusePhotos: boolean
let online: ReturnType<typeof vi.spyOn>
let unlock: () => void
let lastPhoto: number

function answer(method: string, path: string): unknown {
  if (path === '/cases/1') return { id: 1, name: '林宅', clientName: '林小姐', address: '松仁路 1 號', archivedAt: null }
  if (path === '/cases/1/punch-rooms') return rooms
  if (path === '/cases/1/punch-items') return items
  if (path === '/cases/1/schedule') return [{ trade: '油漆' }, { trade: '系統櫃' }]
  if (path === '/cases/1/photos') return { id: ++lastPhoto }
  if (path === '/cases/1/acceptance-link') return { token: 'acc', canClose: true }
  if (path === '/cases/1/punch-dispatch') return { kind: 'crew', token: 'tok', trade: '油漆', crewName: '阿明' }
  if (method === 'POST' && path.endsWith('/quick-records')) return { id: 5, addedToLog: false, changed: false }
  return {}
}

function Place() {
  const { pathname, search } = useLocation()
  return <p>{`在 ${pathname}${decodeURIComponent(search)}`}</p>
}

function open(path: string) {
  window.history.replaceState(null, '', path)
  return render(
    <GuardedRouter>
      <UnsavedEdits page>
        <Routes>
          <Route path="/cases/:caseId/walk/*" element={<PunchWalkPages />} />
        </Routes>
      </UnsavedEdits>
      <Place />
    </GuardedRouter>,
  )
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const pick = async () => fireEvent.change(await screen.findByLabelText('選照片'), { target: { files: [new File(['x'], 'defect.jpg', { type: 'image/jpeg' })] } })
const punches = () => records.flatMap(({ punchItem }) => (punchItem ? [punchItem] : []))

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  records = []
  items = []
  rooms = [room('客廳'), room('主臥'), room('客浴')]
  refusePhotos = false
  lastPhoto = 30
  unlock = stubLocks()
  online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
  rememberSignedIn(true)
  let urls = 0
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:shot-${++urls}`)
  vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined)
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace(/^\/api/, '')
    if (!navigator.onLine) {
      throw new TypeError('Failed to fetch')
    }
    if (path.endsWith('/quick-records')) {
      records.push(JSON.parse(String(init?.body)))
    }
    if (refusePhotos && path.endsWith('/photos')) {
      return new Response(JSON.stringify({ error: 'invalid', message: '照片太大' }), { status: 400 })
    }
    return new Response(JSON.stringify(answer(init?.method ?? 'GET', path)), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }))
})

afterEach(async () => {
  await act(() => sendWaitingDrafts())
  await Promise.all(listQuickDrafts().map(({ id }) => dropQuickDraft(id)))
  act(clearQuickNotices)
  unlock()
  rememberSignedIn(false)
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

describe('a walk through the home before handover', () => {
  it('keeps a defect from the moment of the photo, adds one word, the guessed trade and the place, and sends it once', async () => {
    open('/cases/1/walk')
    await screen.findByRole('heading', { name: '客廳' })
    online.mockReturnValue(false)
    await pick()
    await screen.findByRole('button', { name: '點照片標出位置' })
    await waitFor(() => expect(listQuickDrafts()).toMatchObject([{ kind: 'punch', photosWaiting: 1, value: { location: '客廳', description: '' } }]))

    press('刮傷')
    expect(screen.getByRole('button', { name: '系統櫃' })).toHaveAttribute('aria-pressed', 'true')
    press('油漆')
    press('點照片標出位置')
    press('拍下一張')
    await screen.findByRole('button', { name: '客廳，記了 1 項' })
    await waitFor(() => expect(listQuickDrafts()).toMatchObject([{ value: { location: '客廳', description: '刮傷', trade: '油漆', mark: { photoId: 0, x: 0.5, y: 0.5 } } }]))

    online.mockReturnValue(true)
    await act(() => sendWaitingDrafts())
    expect(punches()).toEqual([{ location: '客廳', description: '刮傷', trade: '油漆', photoIds: [31], mark: { photoId: 0, x: 0.5, y: 0.5 } }])
    expect(quickNotices()).toEqual([])
  })

  it('leaves nothing behind after taking the photo again', async () => {
    open('/cases/1/walk')
    await pick()
    await screen.findByRole('button', { name: '重拍' })
    await waitFor(() => expect(listQuickDrafts()).toHaveLength(1))
    press('重拍')
    await screen.findByRole('button', { name: '客廳，還沒看' })
    await waitFor(() => expect(listQuickDrafts()).toEqual([]))
    await act(() => sendWaitingDrafts())
    expect(records).toEqual([])
  })

  it('sends the defect as it is when the page is left right after the photo', async () => {
    const { unmount } = open('/cases/1/walk')
    await pick()
    await screen.findByRole('button', { name: '重拍' })
    await waitFor(() => expect(listQuickDrafts()).toHaveLength(1))
    unmount()
    await waitFor(() => expect(punches()).toEqual([{ location: '客廳', description: '見照片', trade: '', photoIds: [31] }]))
  })

  it('marks a room as fine, goes to the next one that nobody looked at and warns about the rest', async () => {
    open('/cases/1/walk')
    await screen.findByRole('heading', { name: '客廳' })
    press('沒問題')
    await screen.findByRole('heading', { name: '主臥' })
    await waitFor(() => expect(records.map(({ punchRoom }) => punchRoom)).toEqual([{ room: '客廳', clear: true }]))
    press('客廳，沒問題')
    press('沒問題')
    await waitFor(() => expect(records.map(({ punchRoom }) => punchRoom)).toContainEqual({ room: '客廳', clear: false }))
    press('沒問題')
    await screen.findByRole('heading', { name: '主臥' })
    rooms = [{ ...room('客廳'), clearedAt: new Date().toISOString() }, room('主臥'), room('客浴')]
    press('結束')
    expect(await screen.findByText('還有 2 間沒看：主臥、客浴')).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: '去看主臥' }))
    await screen.findByText('在 /cases/1/walk?room=主臥')
  })

  it('keeps the shutter as the one big action on a phone whose camera is off', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)', addEventListener: () => undefined, removeEventListener: () => undefined }))
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: () => Promise.reject(new Error('NotAllowedError')) } })
    try {
      open('/cases/1/walk')
      const shutter = (await screen.findByLabelText('用手機相機拍')).closest('label')
      expect(shutter).toHaveClass('spot-camera__shutter')
      expect(screen.getByLabelText('選照片').closest('label')).toHaveClass('spot-camera__side')
      expect(screen.getByRole('button', { name: '沒問題' })).toHaveClass('spot-camera__side')
      expect(screen.getByRole('button', { name: '再開一次相機' }).closest('.spot-camera__stage')).not.toBeNull()
    } finally {
      Reflect.deleteProperty(navigator, 'mediaDevices')
    }
  })

  it('stays on the photo when the phone cannot hold it and the server refuses it', async () => {
    unlock()
    unlock = () => undefined
    refusePhotos = true
    open('/cases/1/walk')
    await pick()
    await screen.findByRole('button', { name: '重拍' })
    press('漏漆')
    press('拍下一張')
    expect((await screen.findByRole('alert')).textContent).toBe('還沒存進去：照片太大')
    refusePhotos = false
    press('拍下一張')
    await screen.findByRole('button', { name: '客廳，記了 1 項' })
    expect(punches()).toMatchObject([{ description: '漏漆', trade: '油漆', photoIds: [31] }])
    items = [item(1), item(2, { trade: '系統櫃' })]
    press('結束')
    expect(await screen.findByRole('heading', { name: '還有 2 項要改' })).toBeTruthy()
    expect(screen.getByText('這次記下 1 項，之前記的 1 項')).toBeTruthy()
  })

  it('sends each crew its list in turn and remembers who has it', async () => {
    items = [item(1, { createdAt: new Date().toISOString() }), item(2, { trade: '系統櫃', location: '主臥', description: '刮傷' })]
    open('/cases/1/walk/end')
    expect(await screen.findByRole('heading', { name: '還有 2 項要改' })).toBeTruthy()
    fireEvent.click((await screen.findAllByRole('button', { name: '傳給油漆師傅（1）' }))[0])
    const link = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain('「林宅」驗收有 1 項油漆要麻煩修改')
    fireEvent.click(link)
    expect(await screen.findByText('✓ 已傳')).toBeTruthy()
    expect(screen.getByRole('button', { name: '下一位：系統櫃師傅（1）' })).toBeTruthy()
  })
})

describe('the recheck walk', () => {
  it('shows only what was reported, room by room, passes or sends back, and can take the last answer back', async () => {
    rooms = [room('主臥', [2]), room('客廳', [1, 3])]
    items = [reported(1), reported(2, { location: '主臥', description: '門片刮傷' }), item(3)]
    open('/cases/1/walk/recheck')
    expect(await screen.findByText('門片刮傷')).toBeTruthy()
    expect(screen.getByText('1／2')).toBeTruthy()
    expect(screen.getByRole('img', { name: '主臥 原本' }).getAttribute('src')).toBe('/api/photos/102?size=screen')
    expect(screen.getByRole('img', { name: /主臥 改好/ }).getAttribute('src')).toBe('/api/photos/202?size=screen')

    press('通過')
    expect(await screen.findByText('漏漆')).toBeTruthy()
    press('復原上一項')
    expect(await screen.findByText('門片刮傷')).toBeTruthy()
    press('通過')
    await screen.findByText('漏漆')
    press('還要改')
    press('只改一半')
    press('還要改，看結果')
    await screen.findByText('在 /cases/1/walk/rechecked')
    await waitFor(() => expect(records.map(({ punchRecheck }) => punchRecheck)).toHaveLength(2))
    expect(records.map(({ punchRecheck }) => punchRecheck)).toEqual(
      expect.arrayContaining([
        { itemId: 2, passed: true, note: '', photoIds: [] },
        { itemId: 1, passed: false, note: '只改一半', photoIds: [] },
      ]),
    )
  })

  it('says why it failed last time and keeps that photo apart from the first one', async () => {
    items = [reported(1, { photoIds: [101, 150], mark: { photoId: 150, x: 0.5, y: 0.5 }, recheck: { note: '邊角還有', at: '2026-01-01T00:00:00Z', photoId: 150 } })]
    open('/cases/1/walk/recheck')
    expect(await screen.findByText('邊角還有')).toBeTruthy()
    expect(screen.getByText(/複驗沒過$/)).toBeTruthy()
    expect(screen.getByRole('img', { name: '客廳 原本' }).getAttribute('src')).toBe('/api/photos/101?size=screen')
    expect(screen.getByRole('img', { name: /客廳 改好/ }).getAttribute('src')).toBe('/api/photos/201?size=screen')
    press('看大圖：上次沒過')
    expect(await screen.findByRole('dialog')).toHaveTextContent('上次沒過')
  })

  it('then tells only the crews whose work was sent back', async () => {
    items = [item(1, { recheck: { note: '只改一半', at: new Date().toISOString() } }), item(2, { trade: '系統櫃' }), reported(3, { status: 'fixed', fixedAt: new Date().toISOString() })]
    open('/cases/1/walk/rechecked')
    const sends = within(await screen.findByRole('region', { name: '再請師傅改' }))
    expect(sends.queryByText('系統櫃師傅')).toBeNull()
    expect(screen.getByText('通過 1 項，還要改 1 項')).toBeTruthy()
    fireEvent.click(sends.getAllByRole('button', { name: '傳給油漆師傅（1）' })[0])
    const message = decodeURIComponent((await sends.findByRole('link', { name: '傳到 LINE' })).getAttribute('href') ?? '')
    expect(message).toContain('複驗：只改一半')
    expect(message).toMatch(/\/s\/tok#defects$/)
  })

  it('offers the acceptance link once everything passed', async () => {
    items = [item(1, { status: 'fixed' })]
    open('/cases/1/walk/rechecked')
    await screen.findByRole('heading', { name: '缺失都改好了' })
    press('驗收連結給業主')
    expect(decodeURIComponent((await screen.findByRole('link', { name: '傳到 LINE' })).getAttribute('href') ?? '')).toContain('/s/acc')
    const solid = () => [...document.querySelectorAll('.button--primary, .button--line')].map(({ textContent }) => textContent)
    expect(solid()).toEqual(['傳到 LINE'])
    fireEvent.click(screen.getByRole('link', { name: '傳到 LINE' }))
    await waitFor(() => expect(solid()).toEqual(['回到驗收']))
  })
})
