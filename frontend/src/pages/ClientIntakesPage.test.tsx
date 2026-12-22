import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClientIntake } from '../api/types.ts'
import { emptyLifestyle } from '../lib/intakeLifestyle.ts'
import ClientIntakesPage from './ClientIntakesPage.tsx'

const submitted: ClientIntake = {
  id: 4,
  token: 'tok4',
  label: '王小姐',
  note: '朋友介紹',
  status: 'submitted',
  contactName: '王美麗',
  phone: '0912345678',
  address: '台北市大安區',
  areaPing: 32.5,
  budget: 1500000,
  houseType: 'resale',
  spaces: '三房兩廳',
  finishBy: '2027-06',
  lifestyle: { ...emptyLifestyle, adults: 2, pets: ['cat'], stylesLiked: ['nordic'] },
  photoIds: [11],
  referencePhotoIds: [12],
  createdAt: '2026-12-01T00:00:00Z',
  submittedAt: '2026-12-02T00:00:00Z',
  updatedAt: '2026-12-02T00:00:00Z',
  disabledAt: null,
  caseId: null,
  convertedAt: null,
  lastOpenedAt: null,
  openCount: 0,
  lastRemindedAt: null, remindCount: 0,
}

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

describe('ClientIntakesPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists answers, offers a case and creates a new link', async () => {
    const created: ClientIntake = { ...submitted, id: 5, token: 'tok5', label: '陳先生', note: '', status: 'waiting', contactName: '', submittedAt: null, updatedAt: null }
    const calls: { method: string; url: string; body: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        calls.push({ method, url: String(input), body: init?.body ? JSON.parse(String(init.body)) : undefined })
        return method === 'POST' ? jsonResponse(created, 201) : jsonResponse([submitted])
      }),
    )
    render(
      <MemoryRouter>
        <ClientIntakesPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('王美麗')).toBeInTheDocument()
    expect(screen.getByText('已填')).toBeInTheDocument()
    expect(screen.getByText('預算：約 NT$ 1,500,000（150 萬）')).toBeInTheDocument()
    expect(screen.getByText('同住成員：大人 2 位')).toBeInTheDocument()
    expect(screen.getByText('喜歡的風格：北歐')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '現況照片' }).closest('a')).toHaveAttribute('href', '/api/client-intake-photos/11')
    expect(screen.getByRole('img', { name: '參考照片' }).closest('a')).toHaveAttribute('href', '/api/client-intake-photos/12')
    expect(screen.getByRole('link', { name: '建立案件' })).toHaveAttribute('href', '/cases/new?intake=4')

    fireEvent.change(screen.getByLabelText(/^稱呼/), { target: { value: '陳先生' } })
    fireEvent.click(screen.getByRole('button', { name: '產生需求調查連結' }))
    expect(await screen.findByText('陳先生')).toBeInTheDocument()
    expect(screen.getByText('未填')).toBeInTheDocument()
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({ label: '陳先生', note: '' })
    const lineLinks = screen.getAllByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(lineLinks[0].getAttribute('href') ?? '')).toContain('陳先生您好')
  })

  it('shows when the prospect last opened an unfilled link and opens the linked intake', async () => {
    const opened: ClientIntake = { ...submitted, id: 6, label: '林小姐', contactName: '', status: 'waiting', submittedAt: null, updatedAt: null, lastOpenedAt: '2026-12-14T06:30:00Z', openCount: 2 }
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse([opened])))
    render(
      <MemoryRouter initialEntries={['/intakes?open=6']}>
        <ClientIntakesPage />
      </MemoryRouter>,
    )
    expect(await screen.findByText('已看過、未填')).toBeInTheDocument()
    expect(screen.getByText(/看過，對方還沒填$/)).toBeInTheDocument()
    expect(screen.getByText('林小姐').closest('details')).toHaveAttribute('open')
  })

  it('offers a friendly LINE reminder for links left unfilled for two days', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'))
    const stale: ClientIntake = { ...submitted, id: 7, token: 'tok7', label: '林小姐', contactName: '', status: 'waiting', submittedAt: null, updatedAt: null, createdAt: '2026-12-13T01:00:00Z' }
    const fresh: ClientIntake = { ...stale, id: 8, token: 'tok8', label: '張先生', createdAt: '2026-12-14T03:00:00Z' }
    const posts: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posts.push(String(input))
          return jsonResponse({ ...stale, lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: 1 })
        }
        return jsonResponse([stale, fresh])
      }),
    )
    try {
      render(
        <MemoryRouter>
          <ClientIntakesPage />
        </MemoryRouter>,
      )
      await screen.findByText('林小姐')
      const reminders = screen.getAllByRole('link', { name: 'LINE 提醒填寫' })
      expect(reminders).toHaveLength(1)
      const text = decodeURIComponent(reminders[0].getAttribute('href') ?? '')
      expect(text).toContain('林小姐您好，之前傳給您的裝修需求調查')
      expect(text).toContain('/s/tok7')
      fireEvent.click(reminders[0])
      expect(await screen.findByText('上次提醒 12/15・共 1 次')).toBeTruthy()
      expect(posts).toEqual(['/api/client-intakes/7/reminded'])
    } finally {
      vi.useRealTimers()
    }
  })
})
