import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import type { AgendaLine, MeetingAgenda } from '../api/types.ts'
import MeetingAgendaPage from './MeetingAgendaPage.tsx'

const caseData = { id: 1, name: '林宅', clientName: '林小姐', summary: {} }
const outlets: AgendaLine = { key: 'outlets', kind: 'outlets', title: '開關插座表', gap: { kind: 'outlets', sent: true }, crew: null, forClient: true, outcome: '', decision: '', picked: true }
const own: AgendaLine = { key: 'own:1', kind: 'own', title: '追加預算怎麼談', crew: null, forClient: false, outcome: '', decision: '', picked: true }

function Landed() {
  const { pathname, search, hash } = useLocation()
  return <p>{pathname + search + hash}</p>
}

function show(agenda: Partial<MeetingAgenda>, { saveStatus = 200, view = '' } = {}) {
  const calls: { method: string; path: string; body: unknown }[] = []
  const stored = { lines: [], next: null, lastMeeting: null, ...agenda }
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input)
      const method = init?.method ?? 'GET'
      calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      const status = method === 'PUT' ? saveStatus : 200
      const body = status !== 200 ? { error: 'internal', message: '系統發生錯誤' } : path.endsWith('/meetings') ? { id: 9 } : path.includes('/meeting-agenda') ? stored : caseData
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

afterEach(() => vi.unstubAllGlobals())

it('saves what she typed before it writes the minutes', async () => {
  const calls = show({ lines: [outlets, own] }, { view: 'record' })
  fireEvent.click(within(await screen.findByRole('group', { name: '開關插座表' })).getByRole('button', { name: '談過了' }))
  fireEvent.change(screen.getAllByRole('textbox', { name: '決定了什麼' })[0], { target: { value: '多一個單插' } })
  fireEvent.click(screen.getByRole('button', { name: '整理成會議紀錄' }))
  expect(await screen.findByText('/cases/1?tab=meetings#meeting-9')).toBeInTheDocument()
  const written = calls.filter(({ method }) => method !== 'GET')
  expect(written.map(({ method }) => method)).toEqual(['PUT', 'POST'])
  expect(written[0].body).toEqual({ key: 'outlets', title: '開關插座表', outcome: 'talked', decision: '多一個單插', move: '' })
})

it('does not write the minutes while a decision is not saved', async () => {
  const calls = show({ lines: [outlets] }, { saveStatus: 500, view: 'record' })
  await screen.findByRole('group', { name: '開關插座表' })
  fireEvent.change(screen.getAllByRole('textbox', { name: '決定了什麼' })[0], { target: { value: '多一個單插' } })
  fireEvent.click(screen.getByRole('button', { name: '整理成會議紀錄' }))
  expect(await screen.findByText(/還沒存成功/)).toBeInTheDocument()
  expect(screen.getAllByRole('textbox', { name: '決定了什麼' })[0]).toHaveValue('多一個單插')
  expect(calls.some(({ method }) => method === 'POST')).toBe(false)
})

it('keeps her own lines out of the LINE text until she taps them', async () => {
  show({ lines: [outlets, own] })
  fireEvent.click(await screen.findByRole('button', { name: '先傳給業主' }))
  const text = () => decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')
  expect(text()).toContain('1. 開關插座表')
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
  expect(screen.queryByRole('button', { name: /^壁磚 1的價差/ })).not.toBeInTheDocument()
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
  expect(text).toContain('1. 壁磚 2的價差')
  expect(text).not.toContain('壁磚 1的價差')
  expect(text).not.toContain('開關插座表')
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
  const line = screen.getByRole('group', { name: '開關插座表' })
  fireEvent.click(within(line).getByRole('button', { name: '談過了' }))
  expect(screen.getByText(/會議紀錄會寫「有討論，還沒有決定」/)).toBeInTheDocument()
  fireEvent.click(within(line).getByRole('button', { name: /談過了/ }))
  expect(screen.getByRole('group', { name: '開關插座表' })).toBeInTheDocument()
  expect(calls.some(({ method }) => method === 'POST')).toBe(false)
})

it('sends her to the questions before the first meeting instead of saying nothing is open', async () => {
  show({ firstMeeting: true })
  expect(await screen.findByRole('link', { name: /第一次見面要問的/ })).toHaveAttribute('href', '/cases/1/first-meeting?from=agenda')
  expect(screen.queryByText('沒有等業主決定的事。')).not.toBeInTheDocument()
})
