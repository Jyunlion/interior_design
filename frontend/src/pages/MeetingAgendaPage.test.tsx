import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import type { AgendaLine, MeetingAgenda } from '../api/types.ts'
import MeetingAgendaPage from './MeetingAgendaPage.tsx'

const caseData = { id: 1, name: '林宅', clientName: '林小姐', summary: {} }
const outlets: AgendaLine = { key: 'outlets', kind: 'outlets', title: '開關插座表', gap: { kind: 'outlets', sent: true }, crew: null, forClient: true, outcome: '', decision: '' }
const own: AgendaLine = { key: 'own:1', kind: 'own', title: '追加預算怎麼談', crew: null, forClient: false, outcome: '', decision: '' }

function Landed() {
  const { pathname, search, hash } = useLocation()
  return <p>{pathname + search + hash}</p>
}

function show(agenda: Partial<MeetingAgenda>, saveStatus = 200) {
  const calls: { method: string; path: string; body: unknown }[] = []
  const stored = { lines: [], dropped: [], talked: [], next: null, lastMeeting: null, ...agenda }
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
    <MemoryRouter initialEntries={['/cases/1/agenda']}>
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
  const calls = show({ lines: [outlets, own] })
  fireEvent.click(await screen.findByRole('checkbox', { name: '談過了：開關插座表' }))
  fireEvent.change(screen.getByRole('textbox', { name: '決定了什麼' }), { target: { value: '多一個單插' } })
  fireEvent.click(screen.getByRole('button', { name: '整理成會議紀錄' }))
  expect(await screen.findByText('/cases/1?tab=meetings#meeting-9')).toBeInTheDocument()
  const written = calls.filter(({ method }) => method !== 'GET')
  expect(written.map(({ method }) => method)).toEqual(['PUT', 'POST'])
  expect(written[0].body).toEqual({ key: 'outlets', title: '開關插座表', outcome: 'talked', decision: '多一個單插', dropped: false, move: '' })
})

it('does not write the minutes while a decision is not saved', async () => {
  const calls = show({ lines: [outlets] }, 500)
  fireEvent.click(await screen.findByRole('checkbox', { name: '談過了：開關插座表' }))
  fireEvent.change(screen.getByRole('textbox', { name: '決定了什麼' }), { target: { value: '多一個單插' } })
  fireEvent.click(screen.getByRole('button', { name: '整理成會議紀錄' }))
  expect(await screen.findByText(/還沒存成功/)).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: '決定了什麼' })).toHaveValue('多一個單插')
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

it('puts back what was talked last time as a line not talked yet', async () => {
  const calls = show({ talked: [{ ...outlets, outcome: 'talked', decision: '多一個單插' }] })
  fireEvent.click(await screen.findByRole('button', { name: '這次再談：開關插座表' }))
  await waitFor(() => expect(calls.at(-1)?.body).toMatchObject({ key: 'outlets', outcome: '', decision: '', dropped: false }))
})
