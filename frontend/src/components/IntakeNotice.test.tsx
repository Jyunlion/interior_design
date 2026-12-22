import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClientIntake } from '../api/types.ts'
import { emptyLifestyle } from '../lib/intakeLifestyle.ts'
import IntakeNotice from './IntakeNotice.tsx'

const base: ClientIntake = {
  id: 1, token: 't', label: '林小姐', note: '', status: 'waiting', contactName: '', phone: '', address: '', areaPing: 0, budget: 0,
  houseType: '', spaces: '', finishBy: '', lifestyle: emptyLifestyle, photoIds: [], referencePhotoIds: [], createdAt: '2026-12-01T00:00:00Z', submittedAt: null, updatedAt: null,
  disabledAt: null, caseId: null, convertedAt: null, lastOpenedAt: null, openCount: 0, lastRemindedAt: null, remindCount: 0,
}

function stubIntakes(intakes: ClientIntake[]) {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(intakes), { headers: { 'Content-Type': 'application/json' } }))))
}

describe('IntakeNotice', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('tells the designer who opened the intake but has not filled it', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T00:00:00Z') })
    stubIntakes([
      { ...base, lastOpenedAt: '2026-12-14T06:30:00Z', openCount: 1 },
      { ...base, id: 2, label: '王小姐', status: 'submitted', contactName: '王美麗', submittedAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z' },
    ])
    render(
      <MemoryRouter>
        <IntakeNotice />
      </MemoryRouter>,
    )
    expect(await screen.findByText(/^王美麗 填好需求調查了/)).toHaveTextContent('王美麗 填好需求調查了，已等 1 天')
    const opened = screen.getByText(/^林小姐 .* 看過需求調查，還沒填$/)
    expect(opened.parentElement?.querySelector('a')).toHaveAttribute('href', '/intakes?open=1')
  })

  it('links a single answered intake to its answers and skips paused prospects', async () => {
    const answered: ClientIntake = { ...base, id: 2, status: 'submitted', contactName: '王美麗', submittedAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z' }
    stubIntakes([answered, { ...answered, id: 3, contactName: '張先生', pausedAt: '2026-12-15T00:00:00Z' }])
    render(
      <MemoryRouter>
        <IntakeNotice />
      </MemoryRouter>,
    )
    expect(await screen.findByText(/^王美麗 填好需求調查了/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '查看' })).toHaveAttribute('href', '/intakes?open=2')
  })

  it('shows how long a filled intake has waited in Taipei days and offers a LINE text to arrange the first meeting', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T01:00:00Z') })
    stubIntakes([{ ...base, id: 2, status: 'submitted', contactName: '王美麗', submittedAt: '2026-12-10T17:00:00Z', updatedAt: '2026-12-14T00:00:00Z' }])
    render(
      <MemoryRouter>
        <IntakeNotice />
      </MemoryRouter>,
    )
    expect(await screen.findByText('，已等 4 天')).toBeInTheDocument()
    const line = screen.getByRole('link', { name: 'LINE 約見面：王美麗' })
    const text = decodeURIComponent(line.getAttribute('href') ?? '')
    expect(text).toContain('https://line.me/R/share?text=王美麗您好')
    expect(text).toContain('想跟您約時間見面')
  })

  it('names the longest wait when several prospects are waiting, and does not count the day it was filled', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T01:00:00Z') })
    const filled: ClientIntake = { ...base, id: 2, status: 'submitted', contactName: '王美麗', submittedAt: '2026-12-15T00:00:00Z' }
    stubIntakes([filled, { ...filled, id: 3, contactName: '張先生', submittedAt: '2026-12-12T00:00:00Z' }])
    render(
      <MemoryRouter>
        <IntakeNotice />
      </MemoryRouter>,
    )
    expect(await screen.findByText('，最久已等 3 天')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '查看' })).toHaveAttribute('href', '/intakes')
  })

  it('stays quiet when nobody opened or filled an intake', async () => {
    stubIntakes([base])
    const { container } = render(
      <MemoryRouter>
        <IntakeNotice />
      </MemoryRouter>,
    )
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  const answered: ClientIntake = { ...base, status: 'submitted', contactName: '王美麗', submittedAt: '2026-12-10T00:00:00Z', updatedAt: '2026-12-10T00:00:00Z' }

  function renderNotice(path: (method: string, url: string, body: unknown) => unknown) {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const result = path(init?.method ?? 'GET', String(input), init?.body ? JSON.parse(String(init.body)) : undefined)
        return Promise.resolve(result === null ? new Response(null, { status: 204 }) : new Response(JSON.stringify(result), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter>
        <IntakeNotice />
      </MemoryRouter>,
    )
  }

  it('turns the wait into the meeting once the designer records it', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T02:00:00Z') })
    let current = answered
    renderNotice((method, _url, body) => {
      if (method === 'PUT') {
        expect(body).toEqual({ meetingOn: '2026-12-28', meetingAt: '14:00' })
        current = { ...current, ...(body as object) }
        return current
      }
      return [current]
    })
    expect(await screen.findByText('，已等 12 天')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '約好了' }))
    fireEvent.change(screen.getByLabelText('見面日期'), { target: { value: '2026-12-28' } })
    fireEvent.change(screen.getByLabelText('時間（選填）'), { target: { value: '14:00' } })
    fireEvent.click(screen.getByRole('button', { name: '記下見面時間' }))
    expect(await screen.findByText('王美麗 12/28（一） 14:00 見面')).toBeInTheDocument()
    expect(screen.queryByText(/已等/)).toBeNull()
  })

  it('keeps listing the meeting once after the case exists, and links to the case', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T02:00:00Z') })
    const visit = { id: 7, caseId: 4, caseName: '吳宅', startsOn: '2026-12-26', startsAt: '14:00', title: '初次見面', place: '', note: '', agreed: true, prospect: true, reply: null, createdAt: '' }
    renderNotice((_method, url) => {
      if (url.startsWith('/api/appointments')) {
        expect(url).toContain('from=2026-12-24')
        return [visit, { ...visit, id: 8, startsOn: '2026-12-30', title: '丈量' }, { ...visit, id: 9, caseId: 5, caseName: '已簽約宅', prospect: undefined }]
      }
      return [{ ...answered, status: 'converted', caseId: 4, meetingOn: '2026-12-26', meetingAt: '14:00' }]
    })
    expect(await screen.findByText('吳宅 12/26（六） 14:00 初次見面')).toBeInTheDocument()
    expect(screen.getAllByText(/12\/26|12\/30/)).toHaveLength(1)
    expect(screen.getByRole('link', { name: '查看' })).toHaveAttribute('href', '/cases/4?tab=schedule')
  })

  it('counts a meeting that is still an intake only once and lists the earliest first', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T02:00:00Z') })
    const visit = { id: 7, caseId: 4, caseName: '吳宅', startsOn: '2026-12-26', startsAt: '14:00', title: '初次見面', place: '', note: '', agreed: true, prospect: true, reply: null, createdAt: '' }
    renderNotice((_method, url) =>
      url.startsWith('/api/appointments')
        ? [visit, { ...visit, id: 0, caseId: 0, intakeId: 1, caseName: '王美麗', startsOn: '2026-12-28', startsAt: '' }]
        : [{ ...answered, meetingOn: '2026-12-28' }],
    )
    expect(await screen.findByText('吳宅 12/26（六） 14:00 初次見面，另有 1 位也有約')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '查看' })).toHaveAttribute('href', '/intakes')
  })

  it('asks for the next step after the day and stops asking once answered', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T02:00:00Z') })
    let paused = false
    renderNotice((method, url) => {
      if (method === 'POST') {
        expect(url).toBe('/api/client-intakes/1/pause')
        paused = true
        return null
      }
      return [{ ...answered, meetingOn: '2026-12-28', pausedAt: paused ? '2026-12-29T02:00:00Z' : null }]
    })
    expect(await screen.findByText('王美麗 12/28（一）見面，見過了嗎？選下一步')).toBeInTheDocument()
    expect(screen.queryByText(/已等/)).toBeNull()
    expect(screen.getByRole('link', { name: '建立案件' })).toHaveAttribute('href', '/cases/new?intake=1')
    fireEvent.click(screen.getByRole('button', { name: '暫不進行' }))
    await waitFor(() => expect(screen.queryByText(/見過了嗎/)).toBeNull())
  })
})
