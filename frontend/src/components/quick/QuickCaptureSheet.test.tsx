import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SiteLog } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { newQuickDraft, saveQuickDraft } from '../../lib/quickDrafts.ts'
import { useWhenRecorded } from '../../lib/recorded.ts'
import { rememberSignedIn } from '../../lib/sessionHint.ts'
import { stubLocks } from '../../test/locks.ts'
import { settleEffects } from '../../test/settle.ts'
import GuardedRouter from '../GuardedRouter.tsx'
import QuickCaptureButton from './QuickCaptureButton.tsx'
import { QuickCaptureSheet } from './lazySheet.ts'

const today = todayInTaipei()
const cases = [
  { id: 1, name: '大安陳宅' },
  { id: 2, name: '信義林宅' },
]

type Sent = { method: string; path: string; body: unknown }

let sent: Sent[]
let server: { cases: unknown[]; crews: unknown[]; logs: SiteLog[]; progressToken: string; payees: unknown[]; offline: boolean; nextPhoto: number; spots: unknown[] }
let unlock: () => void

function answer(path: string, method: string): unknown {
  if (path.endsWith('/photos')) return { id: server.nextPhoto++ }
  if (path === '/cases') return server.cases
  if (path.endsWith('/photo-spots')) return server.spots
  if (path.startsWith('/schedule?')) return server.crews
  if (path.endsWith('/site-logs')) return server.logs
  if (path.endsWith('/quick-records')) return { id: 50, addedToLog: server.logs.length > 0, changed: false }
  if (/^\/cases\/\d+\/appointments$/.test(path)) return { appointments: [], progressToken: server.progressToken }
  if (path === '/expense-payees') return server.payees
  if (path === '/studio') return {}
  return method === 'GET' ? [] : { id: 60 }
}

function Page({ pageCase }: { pageCase?: { id: number; name: string } }) {
  const { pathname, search, hash } = useLocation()
  useWhenRecorded(null, recorded)
  return (
    <>
      <p>{`在 ${pathname}${search}${hash}`}</p>
      <QuickCaptureButton pageCase={pageCase} />
    </>
  )
}

const recorded = vi.fn()

function openPage(pageCase?: { id: number; name: string }) {
  return render(
    <GuardedRouter>
      <Routes>
        <Route path="*" element={<Page pageCase={pageCase} />} />
      </Routes>
    </GuardedRouter>,
  )
}

const plus = () => screen.getByRole('button', { name: /^快速新增/ })
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const phoneBack = () => act(async () => window.history.back())
const photo = (name: string) => new File(['x'], name, { type: 'image/gif' })

async function openSheet() {
  fireEvent.click(plus())
  await waitFor(() => expect(screen.getByRole('button', { name: '寫日誌' })).toBeEnabled())
}

async function takePhotos(...names: string[]) {
  fireEvent.change(screen.getByLabelText('拍照記日誌'), { target: { files: names.map(photo) } })
  await screen.findByLabelText('今日施工內容')
}

describe('quick capture', () => {
  beforeAll(() => QuickCaptureSheet.preload())
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
    sent = []
    server = { cases, crews: [], logs: [], progressToken: '', payees: [], offline: false, nextPhoto: 11, spots: [] }
    rememberSignedIn(true)
    unlock = stubLocks()
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).replace(/^\/api/, '')
      const method = init?.method ?? 'GET'
      if (server.offline) {
        throw new TypeError('Failed to fetch')
      }
      if (path.startsWith('/photos/')) {
        return new Response('x', { headers: { 'Content-Type': 'image/jpeg' } })
      }
      if (method !== 'GET') {
        sent.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : 'file' })
      }
      return new Response(JSON.stringify(answer(path, method)), { headers: { 'Content-Type': 'application/json' } })
    }))
  })
  afterEach(() => {
    unlock()
    vi.unstubAllGlobals()
    recorded.mockReset()
  })

  it('goes from camera to a saved log of the case with a crew on site today', async () => {
    server.crews = [{ id: 3, caseId: 2, trade: '木作', crewName: '阿木', startsOn: today, endsOn: today, doneAt: null }]
    openPage()
    await openSheet()
    expect(screen.getByRole('button', { name: /記到（今天有木作）\s*信義林宅/ })).toBeInTheDocument()
    await takePhotos('a.gif', 'b.gif')
    fireEvent.change(screen.getByLabelText('今日施工內容'), { target: { value: '櫃體進場' } })
    fireEvent.change(screen.getByLabelText('照片 2 的說明'), { target: { value: ' 門片對花 ' } })
    press('存到 信義林宅')
    expect(await screen.findByText('✓ 已存到 信義林宅')).toBeInTheDocument()
    expect(sent.filter(({ body }) => body === 'file').map(({ path }) => path)).toEqual(['/cases/2/photos', '/cases/2/photos'])
    expect(sent.at(-1)).toMatchObject({ method: 'POST', path: '/cases/2/quick-records', body: { expense: null, siteLog: { logDate: today, summary: '櫃體進場', concealedWork: false, photoIds: [11, 12], captions: { 12: '門片對花' }, stopReason: '' } } })
    expect(recorded).toHaveBeenCalled()
    expect(localStorage.getItem('quickLastCase')).toContain('2')
    fireEvent.click(screen.getByRole('link', { name: '看這筆' }))
    expect(await screen.findByText('在 /cases/2?tab=logs#site-log-50')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(plus()).toHaveAccessibleName('快速新增')
  })

  it('adds to the log already written today instead of making a second one', async () => {
    server.logs = [{ id: 40, caseId: 1, logDate: today, summary: '早上放樣', concealedWork: false, photoIds: [5], stopReason: '', createdAt: '' }]
    openPage({ id: 1, name: '大安陳宅' })
    await openSheet()
    await takePhotos('a.gif')
    expect(await screen.findByText('會加進今天已有的日誌：「早上放樣」')).toBeInTheDocument()
    press('存到 大安陳宅')
    expect(await screen.findByText('加進今天已有的日誌，1 張照片')).toBeInTheDocument()
    expect(sent.at(-1)).toMatchObject({ path: '/cases/1/quick-records', body: { siteLog: { summary: '', photoIds: [11] } } })
    press('再記一筆')
    expect(screen.getByRole('button', { name: '記支出' })).toBeInTheDocument()
  })

  it('sends photos again to the right case when the case is changed after taking them', async () => {
    openPage({ id: 1, name: '大安陳宅' })
    await openSheet()
    await takePhotos('a.gif')
    await screen.findByAltText('照片 1')
    press(/換案件/)
    fireEvent.click(within(screen.getByRole('list', { name: '選案件' })).getByRole('button', { name: '信義林宅' }))
    press('存到 信義林宅')
    await screen.findByText('✓ 已存到 信義林宅')
    expect(sent.map(({ path }) => path)).toEqual(['/cases/1/photos', '/cases/2/photos', '/cases/2/quick-records'])
    expect(sent.at(-1)?.body).toMatchObject({ siteLog: { photoIds: [12] } })
  })

  it('without a way to keep two tabs apart, keeps what was typed when saving fails and continues it later', async () => {
    unlock()
    const page = openPage({ id: 1, name: '大安陳宅' })
    await openSheet()
    press('加待辦')
    fireEvent.change(await screen.findByLabelText('新增待辦'), { target: { value: '問磁磚顏色' } })
    server.offline = true
    press('存到 大安陳宅')
    expect(await screen.findByRole('alert')).toHaveTextContent('內容留在這台裝置')
    await phoneBack()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(plus()).toHaveAccessibleName('快速新增，1 筆還沒存')
    expect(plus()).toHaveFocus()
    page.unmount()

    server.offline = false
    openPage()
    await openSheet()
    press('繼續：大安陳宅 待辦')
    expect(await screen.findByLabelText('新增待辦')).toHaveValue('問磁磚顏色')
    press('存到 大安陳宅')
    await screen.findByText('待辦：問磁磚顏色')
    expect(sent.at(-1)).toMatchObject({ path: '/cases/1/quick-records', body: { todo: { title: '問磁磚顏色' } } })
    expect(localStorage.getItem('quickLastCase')).toContain('1')
  })

  it('without a way to keep two tabs apart, waits in the open panel for the phone to be back online', async () => {
    unlock()
    openPage({ id: 1, name: '大安陳宅' })
    await openSheet()
    press('寫日誌')
    fireEvent.change(await screen.findByLabelText('今日施工內容'), { target: { value: '放樣完成' } })
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    fireEvent(window, new Event('offline'))
    press('存到 大安陳宅')
    expect(await screen.findByRole('button', { name: '連上網路就自動儲存' })).toBeDisabled()
    expect(screen.getByText('關掉的話，之後要自己按「繼續」再存')).toBeInTheDocument()
    expect(sent).toEqual([])
    onLine.mockReturnValue(true)
    fireEvent(window, new Event('online'))
    await screen.findByText('✓ 已存到 大安陳宅')
    expect(sent).toHaveLength(1)
    onLine.mockRestore()
  })

  it('records an expense with the least typing', async () => {
    openPage({ id: 1, name: '大安陳宅' })
    await openSheet()
    server.payees = [{ payee: '冠軍建材', trade: '', times: 4 }, { payee: '建材行', trade: '', times: 1 }]
    press('記支出')
    press('還缺金額')
    expect(await screen.findByLabelText('金額（NT$）')).toHaveFocus()
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '1200' } })
    press('還缺付給誰')
    expect(screen.getByLabelText('付給誰')).toHaveFocus()
    expect(screen.getByRole('alert')).toHaveTextContent('請點一個對象，或直接打名稱')
    const picks = await screen.findByRole('group', { name: '常付的對象' })
    expect(within(picks).getAllByRole('button').map((pick) => pick.textContent)).toEqual(['冠軍建材', '建材行', '五金行', '水電材料行', '燈具行'])
    press('冠軍建材')
    press('存到 大安陳宅')
    await screen.findByText('支出：冠軍建材 NT$ 1,200')
    expect(sent.at(-1)).toMatchObject({ path: '/cases/1/quick-records', body: { expense: { amount: 1200, payee: '冠軍建材', spentOn: today, paid: true } } })
  })

  it('records a defect', async () => {
    openPage({ id: 1, name: '大安陳宅' })
    await openSheet()
    press('記缺失')
    fireEvent.change(await screen.findByLabelText('缺失說明'), { target: { value: '門片刮傷' } })
    press('存到 大安陳宅')
    await screen.findByText('缺失：門片刮傷')
    expect(sent.at(-1)).toMatchObject({ path: '/cases/1/quick-records', body: { punchItem: { description: '門片刮傷' } } })
  })

  it('records a defect from a photo and one tap', async () => {
    openPage({ id: 1, name: '大安陳宅' })
    await openSheet()
    press('記缺失')
    press('還缺照片或說明')
    expect(screen.getByLabelText('缺失說明')).toHaveFocus()
    fireEvent.change(screen.getByLabelText('拍照或選照片'), { target: { files: [photo('a.gif')] } })
    await screen.findByAltText('已上傳照片')
    press('再選位置或工種')
    press('主臥')
    press('存到 大安陳宅')
    await screen.findByText('缺失：主臥・見照片')
    expect(sent.at(-1)).toMatchObject({ body: { punchItem: { location: '主臥', trade: '', description: '見照片', photoIds: [11] } } })
  })

  it('says who sees the log only when the client has the progress link', async () => {
    const page = openPage({ id: 1, name: '大安陳宅' })
    await openSheet()
    press('寫日誌')
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/cases/1/appointments', expect.anything()))
    expect(screen.queryByText('業主在進度頁看得到這篇日誌')).toBeNull()
    page.unmount()
    server.progressToken = 'token'
    openPage({ id: 1, name: '大安陳宅' })
    await openSheet()
    press('寫日誌')
    expect(await screen.findByText('業主在進度頁看得到這篇日誌')).toBeInTheDocument()
  })

  it('closes with Escape and leaves no extra step in the history', async () => {
    window.history.replaceState(null, '', '/money')
    openPage()
    await openSheet()
    expect(screen.getByRole('dialog', { name: '快速新增' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect((window.history.state as { usr?: unknown }).usr).toBeFalsy())
    expect(screen.getByText('在 /money')).toBeInTheDocument()
  })

  it('stays above the keyboard', async () => {
    const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 })
    vi.stubGlobal('visualViewport', viewport)
    openPage()
    await openSheet()
    const sheet = screen.getByRole('dialog')
    expect(sheet.style.getPropertyValue('--keyboard')).toBe('0px')
    viewport.height = window.innerHeight - 300
    viewport.dispatchEvent(new Event('resize'))
    expect(sheet.style.getPropertyValue('--keyboard')).toBe('300px')
  })

  it('only offers a new case when there is none yet', async () => {
    server.cases = []
    openPage()
    fireEvent.click(plus())
    expect(await screen.findByText('先新增案件，才能記日誌、支出和待辦。')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '新增案件' })).toHaveAttribute('href', '/cases/new')
    expect(screen.queryByRole('button', { name: '記支出' })).toBeNull()
  })

  it('still shows what was not saved when no case is open, and lets her finish it', async () => {
    saveQuickDraft({ ...newQuickDraft('todo', { id: 9, name: '已封存的張宅' }, today), value: { title: '問磁磚顏色' } })
    server.cases = []
    openPage()
    expect(plus()).toHaveAccessibleName('快速新增，1 筆還沒存')
    fireEvent.click(plus())
    expect(await screen.findByText('先新增案件，才能記日誌、支出和待辦。')).toBeInTheDocument()
    const unsaved = within(screen.getByRole('region', { name: '還沒存進系統' }))
    expect(unsaved.getByText('待辦・問磁磚顏色')).toBeInTheDocument()
    fireEvent.click(unsaved.getByRole('button', { name: '繼續：已封存的張宅 待辦' }))
    expect(await screen.findByLabelText('新增待辦')).toHaveValue('問磁磚顏色')
    press('存到 已封存的張宅')
    expect(await screen.findByText('✓ 已存到 已封存的張宅')).toBeInTheDocument()
    expect(sent.at(-1)).toMatchObject({ path: '/cases/9/quick-records' })
    expect(plus()).toHaveAccessibleName('快速新增')
  })

  it('moves an unsaved record to the only open case when its own case is closed', async () => {
    saveQuickDraft({ ...newQuickDraft('todo', { id: 9, name: '已封存的張宅' }, today), value: { title: '問磁磚顏色' } })
    server.cases = [cases[0]]
    openPage()
    await openSheet()
    press('繼續：已封存的張宅 待辦')
    await screen.findByLabelText('新增待辦')
    press(/換案件/)
    fireEvent.click(within(screen.getByRole('list', { name: '選案件' })).getByRole('button', { name: '大安陳宅' }))
    press('存到 大安陳宅')
    await screen.findByText('✓ 已存到 大安陳宅')
    expect(sent.at(-1)).toMatchObject({ path: '/cases/1/quick-records' })
  })

  it('leads to the angles not photographed today, only in a case that has some', async () => {
    const angle = (id: number, name: string, takenOn: string) => ({ id, caseId: 1, name, photos: [{ id: id * 10, takenOn }], pair: null })
    server.spots = [angle(1, '客廳', '2020-01-02'), angle(2, '主臥', today), angle(3, '廚房', '2020-01-02')]
    const { unmount } = openPage({ id: 1, name: '大安陳宅' })
    await openSheet()
    const reminder = await screen.findByRole('link', { name: '同角度拍照客廳、廚房2 個還沒拍' })
    expect(reminder).toHaveAttribute('href', '/cases/1/spots/shoot')
    unmount()
    server.spots = [angle(2, '主臥', today)]
    openPage({ id: 1, name: '大安陳宅' })
    await openSheet()
    await settleEffects()
    expect(screen.queryByText('同角度拍照')).toBeNull()
  })

  it('offers to send a waiting angle photo again, because there is nothing to fill in', async () => {
    saveQuickDraft({ ...newQuickDraft('spot', { id: 1, name: '大安陳宅' }, today), value: { spotId: 5, name: '客廳', photoIds: [31] }, pressed: { login: 'an earlier sign-in' } })
    openPage({ id: 1, name: '大安陳宅' })
    await openSheet()
    expect(screen.getByText('登出過，要再存一次')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^繼續/ })).toBeNull()
    press('再存一次：大安陳宅 同角度照片')
    await waitFor(() => expect(sent.at(-1)).toMatchObject({ path: '/cases/1/quick-records', body: { spotPhoto: { spotId: 5, name: '客廳', photoId: 31, takenOn: today } } }))
    await waitFor(() => expect(screen.queryByText('還沒存進系統')).toBeNull())
  })

  it('asks before throwing away an unsaved record', async () => {
    openPage({ id: 1, name: '大安陳宅' })
    await openSheet()
    press('寫日誌')
    fireEvent.change(await screen.findByLabelText('今日施工內容'), { target: { value: '放樣' } })
    press('回到快速新增')
    press('刪除還沒存的日誌：大安陳宅')
    expect(screen.getByText('日誌・放樣')).toBeInTheDocument()
    press('確定刪除')
    await waitFor(() => expect(screen.queryByText('還沒存進系統')).toBeNull())
  })
})
