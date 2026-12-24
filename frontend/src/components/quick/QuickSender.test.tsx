import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { savePendingPhoto } from '../../lib/pendingPhotos.ts'
import { listQuickDrafts, newQuickDraft, photoScopeOf, saveQuickDraft, type QuickDraft } from '../../lib/quickDrafts.ts'
import { clearQuickNotices, sendWaitingDrafts } from '../../lib/quickSend.ts'
import { currentLogin, rememberSignedIn } from '../../lib/sessionHint.ts'
import { stubLocks } from '../../test/locks.ts'
import GuardedRouter from '../GuardedRouter.tsx'
import QuickCaptureButton from './QuickCaptureButton.tsx'
import QuickSender from './QuickSender.tsx'
import { QuickCaptureSheet } from './lazySheet.ts'

const target = { id: 1, name: '大安陳宅' }
const expenseValue = (amount: string) => ({ input: { spentOn: '2026-12-24', payee: '五金行', trade: '', amount: 0, note: '', paid: true, paidOn: '2026-12-24', photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '' }, amount, invoiceNo: '' })

type Body = { key: string; expense: { amount: number } | null; siteLog: { photoIds: number[] } | null }

let stored: Map<string, Body>
let photosSent: number
let tries: number
let loseAnswers: number
let refuse: boolean
let online: ReturnType<typeof vi.spyOn>
let unlock: () => void

function goOnline(is: boolean) {
  online.mockReturnValue(is)
  act(() => {
    window.dispatchEvent(new Event(is ? 'online' : 'offline'))
  })
}

function pressedDraft(change: Partial<QuickDraft> = {}): QuickDraft {
  return { ...newQuickDraft('expense', target, '2020-01-02'), value: expenseValue('320'), pressed: { login: currentLogin() }, ...change }
}

function openApp() {
  return render(
    <GuardedRouter>
      <QuickCaptureButton pageCase={target} />
      <QuickSender />
    </GuardedRouter>,
  )
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

describe('records sent after the panel was closed', () => {
  beforeAll(() => QuickCaptureSheet.preload())
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    stored = new Map()
    photosSent = 0
    tries = 0
    loseAnswers = 0
    refuse = false
    unlock = stubLocks()
    online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    rememberSignedIn(true)
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).replace(/^\/api/, '')
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
      if (!navigator.onLine) {
        throw new TypeError('Failed to fetch')
      }
      if (path.endsWith('/photos')) {
        photosSent++
        return json({ id: 100 + photosSent })
      }
      if (path.endsWith('/quick-records')) {
        tries++
        if (refuse) {
          return json({ error: 'not_found', message: '找不到資料' }, 404)
        }
        const body = JSON.parse(String(init?.body)) as Body
        const before = stored.get(body.key)
        stored.set(body.key, before ?? body)
        if (loseAnswers > 0) {
          loseAnswers--
          throw new TypeError('connection lost after the server stored it')
        }
        return json({ id: 9, addedToLog: false, changed: before !== undefined && JSON.stringify(before) !== JSON.stringify(body) })
      }
      return json(path === '/cases' ? [target] : [])
    }))
  })
  afterEach(() => {
    act(clearQuickNotices)
    unlock()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('sends what was saved offline after the panel is closed, and says which case and what', async () => {
    openApp()
    press(/^快速新增/)
    await waitFor(() => expect(screen.getByRole('button', { name: '記支出' })).toBeEnabled())
    press('記支出')
    fireEvent.change(await screen.findByLabelText('金額（NT$）'), { target: { value: '320' } })
    fireEvent.change(screen.getByLabelText('付給誰'), { target: { value: '五金行' } })
    goOnline(false)
    press('存到 大安陳宅')
    expect(await screen.findByText('先記在手機，連上網路就自動存到 大安陳宅')).toBeInTheDocument()
    press('再記一筆')
    expect(screen.getByText('連上網路就自動存')).toBeInTheDocument()
    press('關閉')
    expect(tries).toBe(0)

    goOnline(true)
    const result = await screen.findByRole('complementary', { name: '自動儲存結果' })
    expect(within(result).getByText('✓ 已存到 大安陳宅')).toBeInTheDocument()
    expect(within(result).getByText('支出：五金行 NT$ 320')).toBeInTheDocument()
    expect(within(result).getByRole('link', { name: '看這筆' })).toHaveAttribute('href', '/cases/1?tab=expenses')
    expect([...stored.values()].map(({ expense }) => expense?.amount)).toEqual([320])
    expect(screen.getByRole('button', { name: '快速新增' })).toBeInTheDocument()
  })

  it('stores one record when the answer is lost after the server stored it', async () => {
    saveQuickDraft(pressedDraft())
    loseAnswers = 1
    openApp()
    await waitFor(() => expect(tries).toBe(1))
    expect(listQuickDrafts()).toHaveLength(1)
    await act(() => sendWaitingDrafts())
    expect(await screen.findByText('✓ 已存到 大安陳宅')).toBeInTheDocument()
    expect(tries).toBe(2)
    expect(stored.size).toBe(1)
    expect(listQuickDrafts()).toEqual([])
  })

  it('uploads the photos kept on the phone once, then the log', async () => {
    const log = pressedDraft({ kind: 'log', value: { summary: '', concealedWork: false, photoIds: [5] }, photosWaiting: 2 })
    await savePendingPhoto(photoScopeOf(log.id), 'a.jpg', new File(['a'], 'a.jpg', { type: 'image/jpeg' }))
    await savePendingPhoto(photoScopeOf(log.id), 'b.jpg', new File(['b'], 'b.jpg', { type: 'image/jpeg' }))
    saveQuickDraft(log)
    loseAnswers = 1
    openApp()
    await waitFor(() => expect(tries).toBe(1))
    await act(() => sendWaitingDrafts())
    expect(await screen.findByText('1/2（四）日誌，3 張照片')).toBeInTheDocument()
    expect(photosSent).toBe(2)
    expect([...stored.values()].map(({ siteLog }) => siteLog?.photoIds)).toEqual([[5, 101, 102]])
  })

  it('never sends what was not saved, or what was saved before signing out', async () => {
    saveQuickDraft(pressedDraft({ pressed: null }))
    saveQuickDraft(pressedDraft())
    rememberSignedIn(false)
    rememberSignedIn(true)
    openApp()
    await act(() => sendWaitingDrafts())
    expect(tries).toBe(0)
    press(/^快速新增/)
    expect(await screen.findByText('登出過，要打開再存一次')).toBeInTheDocument()
    expect(listQuickDrafts()).toHaveLength(2)
  })

  it('leaves a record alone while another tab is sending or editing it', async () => {
    const draft = pressedDraft()
    saveQuickDraft(draft)
    let finish: () => void = () => undefined
    const other = navigator.locks.request(`quick-draft:${draft.id}`, () => new Promise<void>((done) => (finish = done)))
    openApp()
    await act(() => sendWaitingDrafts())
    expect(tries).toBe(0)
    await act(async () => {
      finish()
      await other
      await sendWaitingDrafts()
    })
    expect(tries).toBe(1)
  })

  it('shows why the server refused, keeps the content and tries again when asked', async () => {
    refuse = true
    saveQuickDraft(pressedDraft())
    openApp()
    expect(await screen.findByRole('alert')).toHaveTextContent('沒存到 大安陳宅這個案件已經不在了，請換一個案件再存')
    await act(() => sendWaitingDrafts())
    expect(tries).toBe(1)
    refuse = false
    press('再試一次')
    expect(await screen.findByText('✓ 已存到 大安陳宅')).toBeInTheDocument()
    expect(listQuickDrafts()).toEqual([])
  })

  it('says so when a photo did not stay on the phone instead of leaving it out', async () => {
    saveQuickDraft(pressedDraft({ kind: 'log', value: { summary: '放樣', concealedWork: false, photoIds: [] }, photosWaiting: 1 }))
    openApp()
    expect(await screen.findByText('有 1 張照片沒有留在這台裝置，請按「繼續」重新加入', undefined, { timeout: 4000 })).toBeInTheDocument()
    expect(tries).toBe(0)
  })

  it('does not hide an edit made after the first try was stored', async () => {
    const draft = pressedDraft()
    saveQuickDraft(draft)
    loseAnswers = 1
    openApp()
    await waitFor(() => expect(tries).toBe(1))
    saveQuickDraft({ ...draft, value: expenseValue('3200') })
    await act(() => sendWaitingDrafts())
    expect(await screen.findByRole('alert')).toHaveTextContent('後來改的內容沒有存')
    expect([...stored.values()].map(({ expense }) => expense?.amount)).toEqual([320])
    expect(listQuickDrafts()).toHaveLength(1)
  })
})
