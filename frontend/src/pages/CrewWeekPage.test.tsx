import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CrewWeekPerson, CrewWeekState } from '../api/types.ts'
import CrewWeekPage from './CrewWeekPage.tsx'

const sentAt = '2026-12-26T02:00:00Z'

function person(id: number, name: string, state: CrewWeekState, link = `schedule-${id}`): CrewWeekPerson {
  const at = state === 'sent' ? '2026-12-25T10:00:00Z' : null
  return {
    key: `contact-${id}`, name, phone: '0912', contactId: id, scheduleToken: link, state, sentAt: at,
    visits: [{ id, caseId: 3, caseName: '王宅', caseAddress: '', trade: '水電', workHours: '', offDays: [], startsOn: '2026-12-28', endsOn: '2026-12-29', state, sentAt: at, seenAt: null, shareToken: `visit-${id}`, ...(state === 'changed' && { before: { startsOn: '2026-12-27', endsOn: '2026-12-27' } }) }],
  }
}

let people: CrewWeekPerson[]
let calls: { method: string; path: string; body: unknown }[]
let toldFails: boolean

function answer(path: string) {
  if (path.startsWith('/api/crew-dates-told')) {
    return path.endsWith('/undo') ? new Response(null, { status: 204 }) : toldFails ? new Response('{}', { status: 500 }) : Response.json({ sentAt })
  }
  if (path === '/api/crew-week/links') {
    people = people.map((each) => ({ ...each, scheduleToken: 'made' }))
  }
  return Response.json({ from: '2026-12-28', to: '2027-01-03', people })
}

function show(url = '/schedule/week') {
  render(
    <MemoryRouter initialEntries={[url]}>
      <CrewWeekPage />
    </MemoryRouter>,
  )
}

describe('CrewWeekPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-26T02:00:00Z'))
    calls = []
    toldFails = false
    people = [person(1, '阿明', 'unsent'), person(2, '阿木', 'changed'), person(3, '阿漆', 'reschedule'), person(4, '阿土', 'sent'), person(5, '阿潔', 'confirmed')]
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ method: init?.method ?? 'GET', path: String(input), body: init?.body ? JSON.parse(String(init.body)) : null })
      return Promise.resolve(answer(String(input)))
    }))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('goes down the list one tap at a time, and undo brings a person back', async () => {
    show()
    const list = await screen.findByRole('list', { name: '要傳的師傅' })
    expect(screen.getByRole('status')).toHaveTextContent('還有 2 位沒傳')
    const first = within(list).getByRole('link', { name: '傳 LINE 給阿明' })
    expect(first).toHaveClass('button--line')
    expect(within(list).getByRole('link', { name: '傳 LINE 給阿木' })).toHaveClass('button--secondary')
    expect(within(list).getByText('改過')).toBeInTheDocument()
    expect(within(list).getByRole('link', { name: '去回覆阿漆' })).toHaveAttribute('href', '/cases/3?tab=schedule#schedule-3')
    expect(within(screen.getByRole('region', { name: '等師傅確認' })).getByRole('button', { name: /^阿土/ })).toHaveTextContent('已傳，還沒確認')
    expect(within(screen.getByRole('region', { name: '不用再傳' })).getByRole('button', { name: /^阿潔/ })).toHaveTextContent('師傅已確認')

    fireEvent.click(first)
    expect(within(list).getByRole('link', { name: '傳 LINE 給阿木' })).toHaveClass('button--line')
    expect(screen.getByRole('status')).toHaveTextContent('還有 1 位沒傳')
    const undo = within(list).getByRole('button', { name: '復原，其實沒傳給阿明' })
    await waitFor(() => expect(undo).toBeEnabled())
    expect(calls.find(({ path }) => path === '/api/crew-dates-told')?.body).toEqual({ visits: [{ id: 1, startsOn: '2026-12-28', endsOn: '2026-12-29' }] })

    fireEvent.click(undo)
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('還有 2 位沒傳'))
    expect(calls.find(({ path }) => path.endsWith('/undo'))?.body).toEqual({ visitIds: [1], sentAt })
  })

  it('does not claim a message was sent when that could not be kept', async () => {
    toldFails = true
    show()
    fireEvent.click(await screen.findByRole('link', { name: '傳 LINE 給阿明' }))
    expect(await screen.findByText('「已傳」沒記到，阿明還列在沒傳的名單。')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('還有 2 位沒傳')
  })

  it('makes missing links first and can show this week', async () => {
    people = [person(1, '阿明', 'unsent', '')]
    show('/schedule/week?week=this')
    expect(await screen.findByRole('link', { name: '傳 LINE 給阿明' })).toHaveAttribute('href', expect.stringContaining('made'))
    expect(calls.map(({ method, path }) => `${method} ${path}`)).toEqual(['GET /api/crew-week?from=2026-12-21', 'POST /api/crew-week/links'])
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('傳這週行程')
    fireEvent.click(screen.getByRole('button', { name: '下週 12/28～1/3' }))
    await waitFor(() => expect(calls.at(-1)?.path).toBe('/api/crew-week?from=2026-12-28'))
  })
})
