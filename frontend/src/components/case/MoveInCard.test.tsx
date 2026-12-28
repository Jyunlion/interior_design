import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseCrewAssignment, CaseMoveIn, CaseMoveInItem } from '../../api/types.ts'
import MoveInCard from './MoveInCard.tsx'

const internet: CaseMoveInItem = { key: 'internet', name: '網路裝機', on: '2027-03-15', estimateOn: '2027-03-15', why: '插座好了才能裝。', bookBy: '2027-03-01' }
const appliances: CaseMoveInItem = { key: 'appliances', name: '冰箱、大型家電', waiting: ['系統櫃'], why: '櫃子好了再進。' }
const furniture: CaseMoveInItem = { key: 'furniture', name: '家具進場', on: '2027-03-22', hidden: true }
const start: CaseMoveIn = { shown: false, items: [internet, appliances, furniture], progressToken: 'tok' }

const caseData = { id: 7, name: '林宅', clientName: '林小姐' }
const visits: CaseCrewAssignment[] = []

function show(answer: CaseMoveIn = start, change: CaseMoveIn = { ...answer, shown: true }, place = '/') {
  const fetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(new Response(JSON.stringify(init?.method === 'GET' || !init?.method ? answer : change), { headers: { 'Content-Type': 'application/json' } })))
  vi.stubGlobal('fetch', fetch)
  const card = (assignments: CaseCrewAssignment[]) => (
    <MemoryRouter initialEntries={[place]}>
      <MoveInCard caseData={caseData} assignments={assignments} />
    </MemoryRouter>
  )
  const view = render(card(visits))
  const sent = () => fetch.mock.calls.filter(([, init]) => init?.method && init.method !== 'GET').map(([url, init]) => ({ url: String(url), method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined }))
  return { fetch, sent, rerender: (assignments: CaseCrewAssignment[]) => view.rerender(card(assignments)), container: view.container }
}

describe('MoveInCard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-20T02:00:00Z') })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('waits for the designer to look before the client sees it', async () => {
    const { sent } = show()
    expect(await screen.findByText('還沒給業主看')).toBeInTheDocument()
    expect(screen.getByText('系統櫃還沒排，排好就有日期')).toBeInTheDocument()
    expect(screen.queryByText('家具進場')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '給業主看' }))
    expect(await screen.findByRole('button', { name: '不給業主看' })).toBeInTheDocument()
    expect(sent()).toEqual([{ url: '/api/cases/7/move-in', method: 'PUT', body: { shown: true } }])
  })

  it('opens when a search answer leads to it', async () => {
    const { container } = show(start, undefined, '/cases/7?tab=schedule#move-in')
    await waitFor(() => expect(container.querySelector('details')?.open).toBe(true))
  })

  it('fixes one day and warns when the schedule passes it', async () => {
    const fixed = { ...internet, fixed: true, on: '2027-03-10', was: '2027-03-15' }
    const { sent } = show(start, { ...start, items: [fixed, appliances] })
    fireEvent.click(await screen.findByRole('button', { name: '改網路裝機' }))
    const form = within(screen.getByRole('form', { name: '改網路裝機' }))
    expect(form.getByText('留空就照排程：3/15（一）')).toBeInTheDocument()
    fireEvent.change(form.getByLabelText('大約哪天之後可以'), { target: { value: '2027-03-10' } })
    fireEvent.click(form.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('排程要到 3/15（一）才好，您定的日期比較早')).toBeInTheDocument()
    expect(screen.queryByRole('form')).toBeNull()
    expect(sent()).toEqual([{ url: '/api/cases/7/move-in/items/internet', method: 'PUT', body: { name: '網路裝機', on: '2027-03-10', hidden: false } }])
  })

  it('adds an own item, and puts one back that this case left out', async () => {
    const { sent } = show()
    fireEvent.click(await screen.findByRole('button', { name: '＋ 加一項' }))
    fireEvent.change(screen.getByLabelText('要做的事'), { target: { value: '鋼琴搬運' } })
    fireEvent.click(screen.getByRole('button', { name: '加入' }))
    await waitFor(() => expect(screen.queryByRole('form')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: '＋ 家具進場' }))
    await waitFor(() => expect(sent()).toHaveLength(2))
    expect(sent().map(({ body }) => body)).toEqual([
      { name: '鋼琴搬運', on: '', hidden: false },
      { name: '家具進場', on: '', hidden: false },
    ])
  })

  it('writes one LINE message and shows the page once it is sent', async () => {
    const { sent } = show()
    fireEvent.click(await screen.findByRole('button', { name: '寫成 LINE 訊息' }))
    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    const text = decodeURIComponent(line.getAttribute('href') ?? '')
    expect(text).toContain('・網路裝機：大約 3/15（一）之後，請在 3/1（一）前先約好')
    expect(text).toContain('/s/tok#move-in-title')
    expect(text).not.toContain('家具進場')
    fireEvent.click(line)
    await waitFor(() => expect(sent()).toEqual([{ url: '/api/cases/7/move-in/told', method: 'POST', body: undefined }]))
  })

  it('follows the schedule and stays away while nothing can be said', async () => {
    const { fetch, rerender, container } = show({ shown: false, items: [appliances], progressToken: '' })
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(container).toBeEmptyDOMElement())
    rerender([])
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  })
})
