import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PhotoSpot } from '../api/types.ts'
import GuardedRouter from '../components/GuardedRouter.tsx'
import SpotStrip from '../components/spots/SpotStrip.tsx'
import UnsavedEdits from '../components/UnsavedEdits.tsx'
import { todayInTaipei } from '../lib/format.ts'
import { dropQuickDraft, listQuickDrafts } from '../lib/quickDrafts.ts'
import { clearQuickNotices, sendWaitingDrafts } from '../lib/quickSend.ts'
import { rememberSignedIn } from '../lib/sessionHint.ts'
import { stubLocks } from '../test/locks.ts'
import PhotoSpotPages from './PhotoSpotPages.tsx'

const today = todayInTaipei()
const theCase = { id: 1, name: '林宅', archivedAt: null as string | null }

type Sent = { method: string; path: string; body: unknown }

let sent: Sent[]
let spots: PhotoSpot[]
let archivedAt: string | null
let refusePhotos: boolean
let online: ReturnType<typeof vi.spyOn>
let unlock: () => void
let stopped: number

const living = (): PhotoSpot => ({
  id: 5,
  caseId: 1,
  name: '客廳',
  photos: [
    { id: 11, takenOn: '2020-03-01', stage: '施工前' },
    { id: 12, takenOn: '2020-04-01', stage: '水電' },
    { id: 13, takenOn: '2020-05-01', stage: '完工後' },
  ],
  pair: null,
})
const bedroom = (): PhotoSpot => ({ id: 6, caseId: 1, name: '主臥', photos: [{ id: 21, takenOn: '2020-03-01' }], pair: null })

function answer(method: string, path: string, body: unknown): unknown {
  if (path === '/cases/1') return { ...theCase, archivedAt }
  if (path === '/cases/1/rooms') return ['主臥']
  if (path === '/cases/1/photo-spots' && method === 'GET') return spots
  if (path === '/cases/1/photo-spots') return { id: 9, caseId: 1, pair: null, photos: [{ id: (body as { photoId: number }).photoId, takenOn: today }], name: (body as { name: string }).name }
  if (path === '/cases/1/photos') return { id: 31 }
  if (path.endsWith('/quick-records')) return { id: 5, addedToLog: false, changed: false }
  if (path === '/photo-spots/5/photos/12') return { ...living(), photos: living().photos.filter(({ id }) => id !== 12) }
  if (path === '/photo-spots/5/photos') return living()
  if (path === '/photo-spots/5/before-after') return { ...living(), pair: { id: 7, beforePhotoId: 11, afterPhotoId: 13 } }
  return {}
}

function Place() {
  const { pathname, search } = useLocation()
  return <p>{`在 ${pathname}${search}`}</p>
}

function open(path: string) {
  window.history.replaceState(null, '', path)
  return render(
    <GuardedRouter>
      <UnsavedEdits page>
        <Routes>
          <Route path="/cases/:caseId/spots/*" element={<PhotoSpotPages />} />
          <Route path="/cases/:caseId" element={<SpotStrip caseData={{ ...theCase, archivedAt } as never} />} />
        </Routes>
      </UnsavedEdits>
      <Place />
    </GuardedRouter>,
  )
}

function useCameraOf(getUserMedia: () => Promise<unknown>) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)', addEventListener: () => undefined, removeEventListener: () => undefined }))
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn(getUserMedia) } })
}

const workingCamera = async () => {
  const track = { stop: () => stopped++, addEventListener: () => undefined }
  return { getTracks: () => [track], getVideoTracks: () => [track] }
}

const picture = () => new File(['x'], 'spot.jpg', { type: 'image/jpeg' })
const pick = (label: string) => fireEvent.change(screen.getByLabelText(label), { target: { files: [picture()] } })
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const records = () => sent.filter(({ path }) => path.endsWith('/quick-records')).map(({ body }) => (body as { spotPhoto: unknown }).spotPhoto)

describe('photos from the same angle', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    sent = []
    spots = [living(), bedroom()]
    archivedAt = null
    refusePhotos = false
    stopped = 0
    unlock = stubLocks()
    online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    rememberSignedIn(true)
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:shot')
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined)
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).replace(/^\/api/, '')
      const method = init?.method ?? 'GET'
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      if (!navigator.onLine) {
        throw new TypeError('Failed to fetch')
      }
      sent.push({ method, path, body })
      if (refusePhotos && path.endsWith('/photos')) {
        return new Response(JSON.stringify({ error: 'invalid', message: '照片太大' }), { status: 400 })
      }
      return new Response(JSON.stringify(answer(method, path, body)), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }))
  })

  afterEach(async () => {
    await act(() => sendWaitingDrafts())
    await Promise.all(listQuickDrafts().map(({ id }) => dropQuickDraft(id)))
    act(clearQuickNotices)
    unlock()
    rememberSignedIn(false)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    Reflect.deleteProperty(navigator, 'mediaDevices')
    window.history.replaceState(null, '', '/')
  })

  it('leads from the bare address to the case place that lists the angles', async () => {
    open('/cases/1/spots')
    expect(await screen.findByRole('heading', { name: '同角度拍照' })).toBeInTheDocument()
    expect(window.location.pathname + window.location.search).toBe('/cases/1?tab=logs')
    expect(window.history.state.usr).toEqual({ siteTool: 'spots' })
  })

  it('without a live camera shows the last photo beside a normal file input, then goes on to the next angle', async () => {
    open('/cases/1/spots/shoot')
    const reference = await screen.findByRole('img', { name: '客廳上一張' })
    expect(reference.getAttribute('src')).toBe('/api/photos/13?size=screen')
    expect(screen.getByText('1／2')).toBeTruthy()
    press('第一張')
    expect(screen.getByRole('img', { name: '客廳第一張' }).getAttribute('src')).toBe('/api/photos/11?size=screen')

    pick('選照片')
    await screen.findByRole('button', { name: '重拍' })
    press('重拍')
    await waitFor(() => pick('選照片'))
    fireEvent.click(await screen.findByRole('button', { name: '留下，拍下一個' }))
    await screen.findByRole('heading', { name: '主臥' })
    await waitFor(() => expect(records()).toEqual([{ spotId: 5, name: '客廳', photoId: 31, takenOn: today }]))

    press('跳過')
    await screen.findByText('在 /cases/1?tab=logs')
  })

  it('keeps a photo taken without a connection and sends it once when the connection is back', async () => {
    open('/cases/1/spots/6')
    fireEvent.click(await screen.findByRole('link', { name: '照這個角度拍' }))
    await screen.findByRole('img', { name: '主臥第一張' })
    online.mockReturnValue(false)
    pick('選照片')
    fireEvent.click(await screen.findByRole('button', { name: '留下' }))
    await screen.findByText('在 /cases/1/spots/6')
    expect(await screen.findByText('1 張等網路就自動存')).toBeTruthy()
    expect(listQuickDrafts()).toMatchObject([{ kind: 'spot', caseId: 1, photosWaiting: 1, value: { spotId: 6, name: '主臥' } }])

    online.mockReturnValue(true)
    await act(() => sendWaitingDrafts())
    expect(records()).toEqual([{ spotId: 6, name: '主臥', photoId: 31, takenOn: today }])
    expect(listQuickDrafts()).toEqual([])
    await waitFor(() => expect(screen.queryByText('1 張等網路就自動存')).toBeNull())
  })

  it('keeps the photo on the screen when the phone cannot hold it and the server refuses it', async () => {
    unlock()
    unlock = () => undefined
    refusePhotos = true
    open('/cases/1/spots/6/shoot')
    await screen.findByRole('img', { name: '主臥第一張' })
    pick('選照片')
    fireEvent.click(await screen.findByRole('button', { name: '留下' }))
    expect((await screen.findByRole('alert')).textContent).toBe('還沒存進去：照片太大')
    refusePhotos = false
    press('留下')
    await screen.findByText('在 /cases/1/spots/6')
    expect(records()).toHaveLength(1)
  })

  it('asks before a photo that was just taken is dropped', async () => {
    open('/cases/1/spots/6/shoot')
    await screen.findByRole('img', { name: '主臥第一張' })
    pick('選照片')
    await screen.findByRole('button', { name: '留下' })
    press('關閉')
    const ask = await screen.findByRole('alertdialog', { name: '還沒儲存' })
    expect(ask.textContent).toContain('「剛拍的照片」還沒儲存。')
    fireEvent.click(within(ask).getByRole('button', { name: '儲存後離開' }))
    await waitFor(() => expect(records()).toHaveLength(1))
    await screen.findByText('在 /cases/1/spots/6')
  })

  it('lays the reference over the live camera and turns the camera off on leaving', async () => {
    useCameraOf(workingCamera)
    vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1080)
    vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(1440)
    const drawn = vi.fn()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: drawn } as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['x'], { type: 'image/jpeg' })))
    const { unmount } = open('/cases/1/spots/5/shoot')
    const shutter = await screen.findByRole<HTMLButtonElement>('button', { name: '拍照' })
    const video = screen.getByLabelText<HTMLVideoElement>('相機畫面')
    await waitFor(() => expect(video.srcObject).not.toBeNull())
    fireEvent(video, new Event('loadedmetadata'))
    await waitFor(() => expect(shutter.disabled).toBe(false))

    const reference = screen.getByRole('img', { name: '客廳上一張' })
    fireEvent.change(screen.getByRole('slider', { name: '疊圖深淺' }), { target: { value: '20' } })
    expect(reference.style.opacity).toBe('0.2')
    const hold = screen.getByRole('button', { name: '按住對照' })
    fireEvent.keyDown(hold, { key: ' ' })
    expect(reference.style.opacity).toBe('1')
    fireEvent.keyUp(hold, { key: ' ' })
    expect(reference.style.opacity).toBe('0.2')

    fireEvent.click(shutter)
    await screen.findByRole('button', { name: '重拍' })
    expect(drawn.mock.calls[0].slice(1)).toEqual([0, 0, 1080, 1440, 0, 0, 1080, 1440])
    expect(stopped).toBe(0)
    unmount()
    expect(stopped).toBe(1)
  })

  it('falls back when the camera is refused and can be asked again', async () => {
    useCameraOf(() => Promise.reject(new Error('NotAllowedError')))
    open('/cases/1/spots/5/shoot')
    await screen.findByLabelText('用手機相機拍')
    expect(screen.getByLabelText('選照片')).toBeTruthy()
    useCameraOf(workingCamera)
    press('再開一次相機')
    await screen.findByRole('button', { name: '拍照' })
  })

  it('names the first photo with one chip', async () => {
    open('/cases/1/spots/new')
    await screen.findByText('選這個角度的第一張照片')
    pick('選照片')
    const save = await screen.findByRole<HTMLButtonElement>('button', { name: '存成角度' })
    expect(save.disabled).toBe(true)
    fireEvent.click(await screen.findByRole('button', { name: '客廳 2' }))
    fireEvent.click(save)
    await screen.findByText('在 /cases/1?tab=logs')
    await waitFor(() => expect(records()).toEqual([{ spotId: 0, name: '客廳 2', photoId: 31, takenOn: today }]))
  })

  it('makes an angle from a site photo, and a photo that already has one opens it', async () => {
    const { unmount } = open('/cases/1/spots/new?photo=44')
    fireEvent.click(await screen.findByRole('button', { name: '廚房' }))
    press('存成角度')
    await screen.findByText('在 /cases/1/spots/9')
    expect(sent.find(({ method, path }) => method === 'POST' && path === '/cases/1/photo-spots')?.body).toEqual({ name: '廚房', photoId: 44 })
    unmount()
    open('/cases/1/spots/new?photo=12')
    await screen.findByText('在 /cases/1/spots/5')
  })

  it('goes through time, removes the shown photo and puts it back', async () => {
    open('/cases/1/spots/5')
    const tape = await screen.findByRole('slider', { name: '拖曳看每一次拍的' })
    expect(tape.getAttribute('aria-valuetext')).toBe('2020/5/1（五），第 3 張，共 3 張')
    fireEvent.keyDown(tape, { key: 'ArrowLeft' })
    expect(screen.getByRole('img', { name: '客廳 2020/4/1（三）' })).toBeTruthy()
    expect(screen.getByText('水電')).toBeTruthy()
    fireEvent.change(tape, { target: { value: '0.4' } })
    fireEvent.pointerUp(tape)
    expect(tape.getAttribute('aria-valuetext')).toContain('第 1 張')
    fireEvent.keyDown(tape, { key: 'ArrowRight' })

    press('移除這張：2020/4/1（三）的照片')
    await screen.findByText('已刪除「2020/4/1（三）的照片」')
    expect(tape.getAttribute('aria-valuetext')).toContain('共 2 張')
    press('復原「2020/4/1（三）的照片」')
    await waitFor(() => expect(tape.getAttribute('aria-valuetext')).toContain('共 3 張'))
    expect(sent.at(-1)).toMatchObject({ method: 'POST', path: '/photo-spots/5/photos', body: { photoId: 12 } })
  })

  it('makes the before-after pair with one press and takes it back', async () => {
    open('/cases/1/spots/5')
    fireEvent.click(await screen.findByRole('button', { name: '前後' }))
    expect(screen.getByRole('slider', { name: '左右拖曳，比較客廳2020/3/1（日）和2020/5/1（五）' })).toBeTruthy()
    press('放進前後對照')
    fireEvent.click(await screen.findByRole('button', { name: '復原前後對照' }))
    await screen.findByRole('button', { name: '放進前後對照' })
    expect(sent.at(-1)).toMatchObject({ method: 'DELETE', path: '/before-after/7' })
  })

  it('shows which angles are done today, and an archived case is read-only', async () => {
    spots[1].photos.push({ id: 22, takenOn: today })
    const { unmount } = open('/cases/1?tab=logs')
    expect((await screen.findByRole('link', { name: '拍剩下的 1 個' })).getAttribute('href')).toBe('/cases/1/spots/shoot')
    expect(screen.getAllByText('✓ 今天')).toHaveLength(1)
    unmount()
    archivedAt = '2026-01-01T00:00:00Z'
    const strip = open('/cases/1?tab=logs')
    await screen.findByText('客廳')
    expect(screen.queryByRole('link', { name: /拍|新角度/ })).toBeNull()
    strip.unmount()
    open('/cases/1/spots/5')
    await screen.findByRole('slider')
    expect(screen.queryByRole('link', { name: '照這個角度拍' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^移除/ })).toBeNull()
  })
})
