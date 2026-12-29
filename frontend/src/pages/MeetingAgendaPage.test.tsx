import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import type { AgendaLine, MeetingAgenda, MeetingChanges, NeedLine } from '../api/types.ts'
import MeetingAgendaPage from './MeetingAgendaPage.tsx'

const caseData = { id: 1, name: '林宅', clientName: '林小姐', summary: {} }
const outlets: AgendaLine = { key: 'outlets', kind: 'outlets', title: '開關插座表', gap: { kind: 'outlets', sent: true }, crew: null, forClient: true, outcome: '', decision: '', picked: true }
const own: AgendaLine = { key: 'own:1', kind: 'own', title: '追加預算怎麼談', crew: null, forClient: false, outcome: '', decision: '', picked: true }

function Landed() {
  const { pathname, search, hash } = useLocation()
  return <p>{pathname + search + hash}</p>
}

const nothing = { needs: [], outlets: [], cabinets: [], lights: [], doors: [], aircons: [], sizes: [] }
const noChanges: MeetingChanges = { startedAt: '2026-12-24T06:00:00Z', before: nothing, after: nothing, proposals: [] }

function show(agenda: Partial<MeetingAgenda>, { saveStatus = 200, view = '', changes = noChanges, chosen = agenda } = {}) {
  const calls: { method: string; path: string; body: unknown }[] = []
  const stored = () => ({ lines: [], next: null, lastMeeting: null, ...(calls.some(({ path }) => path.endsWith('/in-person')) ? chosen : agenda) })
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input)
      const method = init?.method ?? 'GET'
      calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      const status = method === 'PUT' ? saveStatus : 200
      const body = status !== 200 ? { error: 'internal', message: '系統發生錯誤' } : path.endsWith('/meetings') ? { id: 9 } : path.endsWith('/start') ? changes : path.includes('/meeting-agenda') ? stored() : caseData
      return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={[`/cases/1/agenda${view && `?view=${view}`}`]}>
      <Routes>
        <Route path="/cases/:caseId/agenda" element={<MeetingAgendaPage />} />
        <Route path="/cases/:caseId" element={<Landed />} />
      </Routes>
    </MemoryRouter>,
  )
  return calls
}

const openRow = async (title: string) => fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${title}`), expanded: false }))

afterEach(() => vi.unstubAllGlobals())

it('saves what she typed before it writes the minutes', async () => {
  const calls = show({ lines: [outlets, own] }, { view: 'record' })
  await openRow('開關插座表')
  fireEvent.change(screen.getByRole('textbox', { name: '決定了什麼' }), { target: { value: '多一個單插' } })
  fireEvent.click(screen.getByRole('button', { name: '整理成會議紀錄' }))
  expect(await screen.findByText('/cases/1?tab=meetings#meeting-9')).toBeInTheDocument()
  const written = calls.filter(({ method, path }) => method !== 'GET' && !path.endsWith('/start'))
  expect(written.map(({ method, body }) => [method, body])).toEqual([
    ['PUT', { key: 'outlets', title: '開關插座表', outcome: 'talked', decision: '多一個單插', move: '' }],
    ['POST', { changes: [] }],
  ])
})

it('does not write the minutes while a decision is not saved', async () => {
  const calls = show({ lines: [outlets] }, { saveStatus: 500, view: 'record' })
  await openRow('開關插座表')
  fireEvent.change(screen.getByRole('textbox', { name: '決定了什麼' }), { target: { value: '多一個單插' } })
  fireEvent.click(screen.getByRole('button', { name: '整理成會議紀錄' }))
  expect(await screen.findByText(/還沒存成功/)).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: '決定了什麼' })).toHaveValue('多一個單插')
  expect(calls.some(({ path }) => path.endsWith('/meetings'))).toBe(false)
})

it('folds a finished line and never drops what was typed', async () => {
  show({ lines: [outlets, own] }, { view: 'record' })
  await openRow('開關插座表')
  fireEvent.change(screen.getByRole('textbox', { name: '決定了什麼' }), { target: { value: '多一個單插' } })
  fireEvent.click(screen.getByRole('button', { name: '談過了' }))
  expect(screen.queryByRole('textbox', { name: '決定了什麼' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: /^開關插座表/ })).toHaveTextContent('多一個單插')
  await openRow('開關插座表')
  expect(screen.getByRole('button', { name: '談過了' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: '調整：開關插座表' }))
  expect(screen.queryByRole('button', { name: '這次不談' })).not.toBeInTheDocument()
  await openRow('追加預算怎麼談')
  expect(screen.getAllByRole('textbox', { name: '決定了什麼' })).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: '挑要談的' }))
  expect(screen.getByRole('button', { name: /^開關插座表/ })).toBeDisabled()
})

it('records the client’s choice of a material and keeps the line in its place', async () => {
  const options = [{ id: 11, spec: '亮面白', priceDelta: 9000, photoIds: [5] }, { id: 12, spec: '霧面灰', priceDelta: null, photoIds: [] }]
  const tile: AgendaLine = { ...outlets, key: 'selections:客浴 壁磚', kind: 'selections', title: '客浴 壁磚', gap: { kind: 'selections', sent: true }, options }
  const floor: AgendaLine = { ...tile, key: 'selections:客廳 地板', title: '客廳 地板', options: [options[1]] }
  const settled: AgendaLine = { ...tile, gap: undefined, closed: true, outcome: 'talked', inPersonAt: '2026-12-24T06:00:00Z', inPersonUndo: true, options: [{ ...options[0], chosen: true }, options[1]] }
  const calls = show({ lines: [tile, floor] }, { view: 'record', chosen: { lines: [floor, settled] } })
  await openRow('客浴 壁磚')
  expect(screen.queryByRole('button', { name: /業主當面選定/ })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /^A 亮面白/ }))
  fireEvent.click(screen.getByRole('button', { name: '業主當面選定 A' }))
  expect(await screen.findByText('✓ 當面選定')).toBeInTheDocument()
  expect(calls.find(({ path }) => path.endsWith('/selections/11/in-person'))?.body).toEqual({ chosen: true })
  expect(within(screen.getByRole('region', { name: '建材' })).getAllByRole('button', { name: /^客/ }).map((row) => row.textContent)).toEqual([expect.stringContaining('客浴 壁磚'), expect.stringContaining('客廳 地板')])
  fireEvent.click(screen.getByRole('button', { name: '改回還沒選' }))
  await waitFor(() => expect(calls.filter(({ path }) => path.endsWith('/in-person')).at(-1)?.body).toEqual({ chosen: false }))
})

it('lists what changed during the meeting and puts it in the minutes', async () => {
  const added = { id: 3, space: '玄關', text: '穿鞋椅', priority: 'want', note: '', addedByClient: false } as NeedLine
  const calls = show({ lines: [outlets] }, { view: 'record', changes: { ...noChanges, after: { ...nothing, needs: [added] } } })
  expect(await screen.findByText(/^這次改了 1 項/)).toBeInTheDocument()
  expect(screen.getByText(/^需求清單：新增「玄關.*穿鞋椅」/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '整理成會議紀錄' }))
  expect(await screen.findByText('/cases/1?tab=meetings#meeting-9')).toBeInTheDocument()
  expect(calls.at(-1)?.body).toEqual({ changes: [expect.stringMatching(/^需求清單：新增/)] })
})

it('keeps her own lines out of the LINE text until she taps them', async () => {
  show({ lines: [outlets, own] })
  fireEvent.click(await screen.findByRole('button', { name: '先傳給業主' }))
  const text = () => decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')
  expect(text()).toContain('1. 一起看插座和開關夠不夠用')
  expect(text()).not.toContain('追加預算')
  fireEvent.click(within(screen.getByRole('group', { name: /還沒給業主看過/ })).getByRole('button', { name: '追加預算怎麼談' }))
  expect(text()).toContain('2. 追加預算怎麼談')
})

it('adds a whole group with one tap and sends only what is picked', async () => {
  const tile = (n: number): AgendaLine => ({ ...outlets, key: `price:${n}`, kind: 'selections', gap: { kind: 'selection_price' }, title: `壁磚 ${n}的價差`, picked: false })
  const tiles = [1, 2, 3, 4, 5, 6].map(tile)
  const calls = show({ lines: [{ ...outlets, picked: false }, ...tiles] })
  const send = await screen.findByRole('button', { name: '先傳給業主' })
  expect(send).toBeDisabled()
  expect(screen.queryByRole('button', { pressed: false, name: /^壁磚 1的價差/ })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '整組加入：選材價差' }))
  expect(screen.getByRole('button', { name: '開會時記（6）' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /一件一件挑/ }))
  fireEvent.click(screen.getByRole('button', { name: /^壁磚 1的價差/ }))
  await waitFor(() => expect(calls.filter(({ method }) => method === 'PUT').map(({ body }) => body)).toEqual([
    { lines: tiles.map(({ key, title }) => ({ key, title })), picked: true },
    { lines: [{ key: 'price:1', title: '壁磚 1的價差' }], picked: false },
  ]))
  fireEvent.click(send)
  const text = decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')
  expect(text).toContain('1. 選好的建材，跟您說明加減的價錢：壁磚的2、壁磚的3')
  expect(text).not.toContain('壁磚的1')
  expect(text).not.toContain('插座')
})

it('says on the row why it is already picked', async () => {
  show({ lines: [{ ...outlets, dueOn: '2027-01-05' }, { ...own, deferred: true, lastNote: '等報價' }] })
  expect(await screen.findByText('1/5（二）前要決定')).toHaveClass('agenda-pick__reason')
  expect(screen.getByText('上次說下次再談：等報價')).toHaveClass('agenda-pick__reason')
  expect(screen.queryByText(/點一下加入或拿掉/)).not.toBeInTheDocument()
})

it('puts a pick back when it could not be saved', async () => {
  show({ lines: [{ ...outlets, picked: false }] }, { saveStatus: 500 })
  const row = await screen.findByRole('button', { name: /^開關插座表/ })
  fireEvent.click(row)
  expect(row).toHaveAttribute('aria-pressed', 'true')
  await waitFor(() => expect(row).toHaveAttribute('aria-pressed', 'false'))
  expect(screen.getByText('系統發生錯誤')).toBeInTheDocument()
})

it('says how to finish when nothing was marked as discussed', async () => {
  const calls = show({ lines: [outlets] })
  fireEvent.click(await screen.findByRole('button', { name: '整理成會議紀錄' }))
  expect(screen.getByRole('status')).toHaveTextContent('先在談過的事按「談過了」')
  await openRow('開關插座表')
  fireEvent.click(screen.getByRole('button', { name: '談過了' }))
  expect(screen.getByText(/會議紀錄會寫「有討論，還沒有決定」/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '談過了' }))
  expect(screen.getByRole('button', { name: '談過了' })).toHaveAttribute('aria-pressed', 'false')
  expect(calls.some(({ path }) => path.endsWith('/meetings'))).toBe(false)
})

it('sends her to the questions before the first meeting instead of saying nothing is open', async () => {
  show({ firstMeeting: true })
  expect(await screen.findByRole('link', { name: /第一次見面要問的/ })).toHaveAttribute('href', '/cases/1/first-meeting?from=agenda')
  expect(screen.queryByText('沒有等業主決定的事。')).not.toBeInTheDocument()
})

it('lists the borrowed samples to bring, and nothing when there are none', async () => {
  const piece = { vendor: '冠軍建材', returnOn: '2026-12-24', borrowedOn: '2026-12-10', caseId: 1, caseName: '林宅', selectionId: 0, selectionName: '', materialId: 0, materialName: '', photoId: 0, returnedAt: null }
  show({ lines: [outlets], samples: [{ ...piece, id: 5, name: '灰色霧面' }, { ...piece, id: 6, name: '' }] })
  const samples = await screen.findByRole('region', { name: '要帶的樣品' })
  expect(within(samples).getByRole('heading', { name: '要帶的樣品 2 件' })).toBeInTheDocument()
  expect(within(samples).getByRole('link', { name: /灰色霧面/ })).toHaveAttribute('href', '/catalog/materials/samples')
  expect(within(samples).getByRole('link', { name: '＋ 再借' })).toHaveAttribute('href', '/catalog/materials/samples?item=new&case=1')
})

it('leaves the samples out when nothing is borrowed for the case', async () => {
  show({ lines: [outlets] })
  await screen.findByText('開關插座表')
  expect(screen.queryByRole('region', { name: '要帶的樣品' })).toBeNull()
})
