import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AwayPeriod, AwayPlan } from '../api/types.ts'
import { formatDayRange, addDays } from '../lib/dateText.ts'
import { todayInTaipei } from '../lib/format.ts'
import DaysAwayPage from './DaysAwayPage.tsx'

const today = todayInTaipei()
const trip: AwayPeriod = { id: 1, startsOn: addDays(today, 5), endsOn: addDays(today, 8), note: '回老家' }
const old: AwayPeriod = { id: 2, startsOn: addDays(today, -9), endsOn: addDays(today, -8), note: '' }
const range = formatDayRange(trip.startsOn, trip.endsOn)

const plan: AwayPlan = {
  ...trip,
  crews: [{ assignmentId: 5, caseId: 1, caseName: '王宅', trade: '木作', crewName: '阿木', from: trip.startsOn, to: trip.endsOn }],
  appointments: [{ id: 3, caseId: 1, caseName: '王宅', clientName: '王小姐', startsOn: trip.startsOn, startsAt: '10:00', title: '丈量' }],
  installments: [],
  deliveries: [{ orderId: 31, caseId: 1, caseName: '王宅', item: '五金', vendor: '', on: trip.startsOn }],
  followUps: [{ kind: 'todo', id: 41, caseId: 1, caseName: '王宅', title: '叫料', on: trip.startsOn }],
  otherClients: [],
  sent: [{ person: 'case:1', sentAt: '2026-12-20T02:00:00Z' }],
}

function stubApi(periods: AwayPeriod[], shown: AwayPlan = plan) {
  const requests: { method: string; url: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      requests.push({ method, url, body })
      const answer = url.endsWith('/sent') ? { person: body.person, sentAt: '2026-12-28T02:00:00Z' } : method === 'POST' ? { id: 7, ...body } : method === 'PUT' ? { id: 1, ...body } : url.endsWith('/away-periods') ? periods : shown
      return Promise.resolve(method === 'DELETE' ? new Response(null, { status: 204 }) : new Response(JSON.stringify(answer), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter>
      <DaysAwayPage />
    </MemoryRouter>,
  )
  return requests
}

describe('DaysAwayPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('連著告訴兩位，兩位都記住', async () => {
    const answers: (() => void)[] = []
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
    const crew = plan.crews[0]
    const two: AwayPlan = { ...plan, crews: [crew, { ...crew, assignmentId: 6, crewName: '阿土' }] }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/sent')) {
          const { person } = JSON.parse(String(init?.body))
          return new Promise((resolve) => answers.push(() => resolve(json({ person, sentAt: '2026-12-28T02:00:00Z' }))))
        }
        return Promise.resolve(json(url.endsWith('/away-periods') ? [trip] : two))
      }),
    )
    render(
      <MemoryRouter>
        <DaysAwayPage />
      </MemoryRouter>,
    )
    const card = await screen.findByRole('article', { name: range })
    fireEvent.click(await within(card).findByRole('link', { name: '用 LINE 告訴阿木' }))
    fireEvent.click(within(card).getByRole('link', { name: '用 LINE 告訴阿土' }))
    await waitFor(() => expect(answers).toHaveLength(2))
    await act(async () => answers[0]())
    await act(async () => answers[1]())
    expect(within(card).getByText('都告訴過了')).toBeVisible()
  })

  it('最近的一段直接列出那幾天的事，告訴過的會記住', async () => {
    const requests = stubApi([old, trip])
    const card = await screen.findByRole('article', { name: range })
    expect(await within(card).findByText('還有 1 位沒告訴')).toBeVisible()
    expect(within(card).getByRole('link', { name: '再傳 LINE 告訴王宅 業主' })).toBeVisible()
    expect(within(card).getByRole('region', { name: '會到的貨' })).toHaveTextContent('王宅・五金')
    expect(within(card).getByRole('region', { name: '到期的事' })).toHaveTextContent('王宅・叫料')
    const tell = within(card).getByRole('link', { name: '用 LINE 告訴阿木' })
    expect(decodeURIComponent(tell.getAttribute('href') ?? '')).toContain('阿木師傅您好，跟您說一聲')
    expect(decodeURIComponent(tell.getAttribute('href') ?? '')).not.toContain('回老家')
    fireEvent.click(tell)
    expect(await within(card).findByText('都告訴過了')).toBeVisible()
    expect(requests.at(-1)).toMatchObject({ method: 'POST', url: '/api/away-periods/1/sent', body: { person: 'crew:阿木' } })
    expect(screen.getByText('過去的（1）')).toBeVisible()
  })

  it('只選一天就能新增', async () => {
    const requests = stubApi([])
    expect(await screen.findByText('接下來沒有不在的日子')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '新增不在的日子' }))
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('請選開始不在的日期')).toBeVisible()
    fireEvent.change(screen.getByLabelText(/^從哪天/), { target: { value: addDays(today, 3) } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await screen.findByText('已儲存')
    expect(requests.find(({ method }) => method === 'POST')?.body).toEqual({ startsOn: addDays(today, 3), endsOn: addDays(today, 3), note: '' })
  })

  it('修改日期前先說要重新告訴，刪除要確認', async () => {
    const requests = stubApi([trip])
    fireEvent.click(await screen.findByRole('button', { name: `修改 ${range}` }))
    expect(screen.queryByText(/要重新告訴大家/)).toBeNull()
    fireEvent.change(screen.getByLabelText('到哪天（含）'), { target: { value: addDays(today, 9) } })
    expect(screen.getByText(/要重新告訴大家/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    fireEvent.click(screen.getByRole('button', { name: `刪除 ${range}` }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '確定刪除' }))
    await waitFor(() => expect(requests.some(({ method }) => method === 'DELETE')).toBe(true))
    expect(await screen.findByText('接下來沒有不在的日子')).toBeVisible()
  })

  it('那幾天沒事時直接說', async () => {
    stubApi([trip], { ...plan, crews: [], appointments: [], deliveries: [], followUps: [], sent: [] })
    expect(await screen.findByText(/這幾天沒有排工班/)).toBeVisible()
  })

  it('告訴業主後，那個約就寫約新時間', async () => {
    stubApi([trip], { ...plan, sent: [] })
    fireEvent.click(await screen.findByRole('link', { name: '用 LINE 告訴王宅 業主' }))
    expect(await screen.findByRole('link', { name: /約新時間/ })).toHaveAttribute('href', '/cases/1?tab=visits&visit=3')
  })

  it('施工中沒有約的業主收起來，不算還沒告訴的人', async () => {
    const requests = stubApi([trip], { ...plan, otherClients: [{ caseId: 4, caseName: '周宅', clientName: '周小姐' }] })
    expect(await screen.findByText('還有 1 位沒告訴')).toBeVisible()
    fireEvent.click(screen.getByText('施工中、那幾天沒有約的業主（1）'))
    fireEvent.click(screen.getByRole('link', { name: '用 LINE 告訴周宅 業主' }))
    await waitFor(() => expect(requests.at(-1)).toMatchObject({ method: 'POST', body: { person: 'case:4' } }))
    expect(screen.getByText('還有 1 位沒告訴')).toBeVisible()
  })
})
