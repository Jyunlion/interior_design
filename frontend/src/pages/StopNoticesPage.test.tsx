import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StopNotice } from '../api/types.ts'
import StopNoticesPage from './StopNoticesPage.tsx'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const cases = [
  { id: 1, name: '林宅', clientName: '林小姐', archivedAt: null, acceptedAt: null },
  { id: 2, name: '陳宅', clientName: '', archivedAt: null, acceptedAt: null },
  { id: 3, name: '王宅', clientName: '', archivedAt: null, acceptedAt: '2026-12-01T00:00:00Z' },
]

const saved: StopNotice = {
  id: 7,
  title: '春節停工公告',
  startsOn: '2027-02-05',
  endsOn: '2027-02-14',
  message: '有急事請 LINE 我',
  cases: [{ caseId: 1, name: '林宅', clientName: '林小姐', clientSentAt: null, crews: [{ assignmentId: 11, trade: '木作', crewName: '阿木', startsOn: '2027-02-15', endsOn: '2027-02-20', sentAt: null }] }],
  createdAt: '2026-12-19T00:00:00Z',
  updatedAt: '2026-12-19T00:00:00Z',
}

function stubApi(requests: { method: string; url: string; body: unknown }[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      requests.push({ method, url, body })
      if (url.endsWith('/api/cases')) {
        return Promise.resolve(jsonResponse(cases))
      }
      if (url.endsWith('/progress-link') || url.endsWith('/link')) {
        return Promise.resolve(jsonResponse({ token: url.endsWith('/link') ? 'crewtoken' : 'progresstoken', work: { items: [] } }))
      }
      if (url.endsWith('/sent')) {
        const crewSent = (body as { assignmentId: number }).assignmentId === 11
        const [linked] = saved.cases
        return Promise.resolve(
          jsonResponse({
            ...saved,
            cases: [{ ...linked, clientSentAt: crewSent ? null : '2026-12-19T01:00:00Z', crews: linked.crews.map((crew) => ({ ...crew, sentAt: crewSent ? '2026-12-19T01:00:00Z' : null })) }],
          }),
        )
      }
      if (method === 'POST') {
        return Promise.resolve(jsonResponse(saved, 201))
      }
      if (method === 'DELETE') {
        return Promise.resolve(new Response(null, { status: 204 }))
      }
      return Promise.resolve(jsonResponse(requests.some((r) => r.method === 'POST') ? [saved] : []))
    }),
  )
}

describe('StopNoticesPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('creates a notice for active cases with defaults and checks the dates first', async () => {
    const requests: { method: string; url: string; body: unknown }[] = []
    stubApi(requests)
    render(
      <MemoryRouter>
        <StopNoticesPage />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '新增停工公告' }))
    expect(screen.getByLabelText('標題')).toHaveValue('春節停工公告')
    expect(screen.getByRole('checkbox', { name: '林宅' })).toBeChecked()
    expect(screen.queryByRole('checkbox', { name: '王宅' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: '陳宅' }))
    fireEvent.click(screen.getByRole('button', { name: '儲存公告' }))
    expect(await screen.findByText('請填停工開始日')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/^停工開始/), { target: { value: '2027-02-05' } })
    fireEvent.change(screen.getByLabelText('停工結束（含）'), { target: { value: '2027-02-14' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存公告' }))
    expect(await screen.findByText(/已儲存/)).toBeInTheDocument()
    const created = requests.find((r) => r.method === 'POST')
    expect(created?.body).toMatchObject({ title: '春節停工公告', startsOn: '2027-02-05', endsOn: '2027-02-14', caseIds: [1] })
  })

  it('builds client and crew LINE text one case at a time', async () => {
    const requests: { method: string; url: string; body: unknown }[] = [{ method: 'POST', url: '', body: null }]
    stubApi(requests)
    render(
      <MemoryRouter>
        <StopNoticesPage />
      </MemoryRouter>,
    )
    const card = await screen.findByRole('article', { name: '春節停工公告' })
    fireEvent.click(within(card).getByRole('button', { name: '傳給業主與師傅' }))
    fireEvent.click(within(card).getByRole('button', { name: '林宅業主訊息' }))
    const line = await within(card).findByRole('link', { name: '傳到 LINE' })
    const text = decodeURIComponent(line.getAttribute('href')?.split('text=')[1] ?? '')
    expect(text).toContain('林小姐您好，「林宅」春節停工公告：2/5（五）～2/14（日）停工。')
    expect(text).toContain('/s/progresstoken')

    fireEvent.click(within(card).getByRole('button', { name: '林宅木作師傅訊息' }))
    expect(await within(card).findByText('傳給阿木')).toBeInTheDocument()
    expect(requests.some((r) => r.url.endsWith('/api/schedule/11/link') && r.method === 'POST')).toBe(true)
  })

  it('marks each audience 未傳 until its text is shared, then 已傳', async () => {
    const requests: { method: string; url: string; body: unknown }[] = [{ method: 'POST', url: '', body: null }]
    stubApi(requests)
    render(
      <MemoryRouter>
        <StopNoticesPage />
      </MemoryRouter>,
    )
    const card = await screen.findByRole('article', { name: '春節停工公告' })
    expect(within(card).getByText('還有 1 案沒通知完。')).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: '傳給業主與師傅' }))
    expect(within(card).getByText('業主未傳')).toBeInTheDocument()
    expect(within(card).getByText('阿木未傳')).toBeInTheDocument()

    fireEvent.click(within(card).getByRole('button', { name: '林宅業主訊息' }))
    fireEvent.click(await within(card).findByRole('link', { name: '傳到 LINE' }))
    expect(await within(card).findByText('業主已傳')).toBeInTheDocument()
    expect(within(card).getByText('阿木未傳')).toBeInTheDocument()
    expect(requests.find((r) => r.url.endsWith('/api/stop-notices/7/sent'))?.body).toEqual({ caseId: 1, assignmentId: 0 })

    fireEvent.click(within(card).getByRole('button', { name: '林宅木作師傅訊息' }))
    await within(card).findByText('傳給阿木')
    fireEvent.click(within(card).getByRole('link', { name: '傳到 LINE' }))
    expect(await within(card).findByText('阿木已傳')).toBeInTheDocument()
    expect(requests.filter((r) => r.url.endsWith('/sent')).at(-1)?.body).toEqual({ caseId: 1, assignmentId: 11 })
  })
})
