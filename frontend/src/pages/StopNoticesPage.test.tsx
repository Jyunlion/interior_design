import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StopNotice } from '../api/types.ts'
import { completeStudio } from '../test/studio.ts'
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
  billing: [],
  createdAt: '2026-12-19T00:00:00Z',
  updatedAt: '2026-12-19T00:00:00Z',
}

const withBilling: StopNotice = {
  ...saved,
  startsOn: '2099-02-05',
  endsOn: '2099-02-14',
  billing: [
    { milestoneId: 31, caseId: 1, name: '開工款', ordinal: 1, amount: 300000, readyNow: true, readyOn: '2099-01-02', triggerKind: 'quote_confirmed' },
    { milestoneId: 32, caseId: 1, name: '木作進場', ordinal: 2, amount: 250000, readyNow: false, readyOn: '2099-01-10', triggerKind: 'trade_start', trade: '木作' },
  ],
}

const withResume: StopNotice = {
  ...saved,
  resume: {
    cases: [
      {
        caseId: 1,
        name: '林宅',
        clientName: '林小姐',
        address: '台北市信義路一段 1 號',
        workHours: '9:00-17:00',
        resumesOn: '2027-02-15',
        firstWeekEndsOn: '2027-02-23',
        crews: [
          { assignmentId: 11, trade: '木作', crewName: '阿木', entersOn: '2027-02-15', startsOn: '2027-02-15', endsOn: '2027-02-20', confirmedAt: null },
          { assignmentId: 12, trade: '油漆', crewName: '阿漆', entersOn: '2027-02-18', startsOn: '2027-02-18', endsOn: '2027-02-19', confirmedAt: '2027-02-12T01:00:00Z' },
        ],
      },
    ],
  },
}

const requestedMilestone = { id: 31, name: '開工款', amount: 300000, paidAmount: 0, status: 'requested', dueOn: null, requestedAt: '2099-01-03T00:00:00Z', shareToken: 'paytoken' }

function stubApi(requests: { method: string; url: string; body: unknown }[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      requests.push({ method, url, body })
      if (url.endsWith('/api/payments/31/request')) {
        return Promise.resolve(jsonResponse(requestedMilestone))
      }
      if (url.endsWith('/api/studio')) {
        return Promise.resolve(jsonResponse(completeStudio))
      }
      if (url.endsWith('/api/stop-notices') && method === 'GET' && requests.some((r) => r.method === 'RESUME')) {
        return Promise.resolve(jsonResponse([withResume]))
      }
      if (url.endsWith('/api/stop-notices') && method === 'GET' && requests.some((r) => r.method === 'BILLING')) {
        return Promise.resolve(jsonResponse([withBilling]))
      }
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

  it('lists installments billable before the break, requests one and can add them to the client text', async () => {
    const requests: { method: string; url: string; body: unknown }[] = [{ method: 'BILLING', url: '', body: null }]
    stubApi(requests)
    render(
      <MemoryRouter>
        <StopNoticesPage />
      </MemoryRouter>,
    )
    const card = await screen.findByRole('article', { name: '春節停工公告' })
    const section = within(card).getByRole('region', { name: '停工前可以請的款' })
    expect(within(section).getByText('林宅・第 1 期 開工款')).toBeInTheDocument()
    expect(within(section).getByText('預計 1/10「木作」進場後可請')).toBeInTheDocument()
    expect(within(section).getByRole('link', { name: '到帳務請款' })).toHaveAttribute('href', '/cases/1?tab=payments')
    expect(within(section).getByText('停工前可請合計').parentElement).toHaveTextContent('NT$ 550,000')

    fireEvent.click(within(section).getByRole('button', { name: /^請款 NT\$ [\d,]+：林宅第 1 期$/ }))
    const payLine = await within(section).findByRole('link', { name: /^傳到 LINE：.+ NT\$\s300,000$/ })
    const payText = decodeURIComponent(payLine.getAttribute('href')?.split('text=')[1] ?? '')
    expect(payText).toContain('「林宅」開工款 NT$ 300,000 請款通知')
    expect(payText).toContain('/s/paytoken')
    expect(requests.some((r) => r.method === 'POST' && r.url.endsWith('/api/payments/31/request'))).toBe(true)

    fireEvent.click(within(card).getByRole('button', { name: '傳給業主與師傅' }))
    const tick = within(card).getByRole('checkbox', { name: /停工前請款/ })
    expect(tick).not.toBeChecked()
    fireEvent.click(within(card).getByRole('button', { name: '林宅業主訊息' }))
    let line = await within(card).findAllByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(line[line.length - 1].getAttribute('href') ?? '')).not.toContain('停工前請款')

    fireEvent.click(tick)
    fireEvent.click(within(card).getByRole('button', { name: '林宅業主訊息' }))
    await within(card).findByText('傳給林小姐')
    line = within(card).getAllByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(line[line.length - 1].getAttribute('href') ?? '')).toContain('停工前請款：第 1 期 NT$ 300,000、第 2 期 NT$ 250,000')
  })

  it('shows the resume checklist with confirmation states and builds crew and client resume text', async () => {
    const requests: { method: string; url: string; body: unknown }[] = [{ method: 'RESUME', url: '', body: null }]
    stubApi(requests)
    render(
      <MemoryRouter>
        <StopNoticesPage />
      </MemoryRouter>,
    )
    const checklist = await screen.findByRole('region', { name: '復工清單' })
    expect(within(checklist).getByText('還有 1 位師傅沒確認進場。', { exact: false })).toBeInTheDocument()
    expect(within(checklist).getByText('2/15（一） 起復工')).toBeInTheDocument()
    expect(within(checklist).getByText('未確認')).toBeInTheDocument()
    expect(within(checklist).getByText('已確認')).toBeInTheDocument()

    fireEvent.click(within(checklist).getByRole('button', { name: '林宅復工訊息：木作・阿木' }))
    let line = await within(checklist).findByRole('link', { name: '傳到 LINE' })
    let text = decodeURIComponent(line.getAttribute('href')?.split('text=')[1] ?? '')
    expect(text).toContain('阿木師傅您好，「林宅」年後復工：2/15（週一）起進場。\n地址：台北市信義路一段 1 號\n可施工時間：9:00-17:00\n請按連結確認進場：')
    expect(text).toContain('/s/crewtoken')

    fireEvent.click(within(checklist).getByRole('button', { name: '林宅業主復工訊息' }))
    await within(checklist).findByText('傳給林小姐')
    line = within(checklist).getByRole('link', { name: '傳到 LINE' })
    text = decodeURIComponent(line.getAttribute('href')?.split('text=')[1] ?? '')
    expect(text).toContain('林小姐您好，「林宅」2/15（週一）起復工，第一週安排：\n・2/15（一） 木作\n・2/18（四） 油漆')
    expect(text).toContain('/s/progresstoken')
  })

  it('hides the resume checklist outside the resume window', async () => {
    const requests: { method: string; url: string; body: unknown }[] = [{ method: 'POST', url: '', body: null }]
    stubApi(requests)
    render(
      <MemoryRouter>
        <StopNoticesPage />
      </MemoryRouter>,
    )
    await screen.findByRole('article', { name: '春節停工公告' })
    expect(screen.queryByRole('region', { name: '復工清單' })).not.toBeInTheDocument()
  })
})
