import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseCrewAssignment, CaseMoveIn, CaseMoveInArrangement, CaseMoveInItem } from '../../api/types.ts'
import MoveInCard from './MoveInCard.tsx'

const internet: CaseMoveInItem = { key: 'internet', name: '網路裝機', on: '2027-03-15', estimateOn: '2027-03-15', why: '插座好了才能裝。', bookBy: '2027-03-01' }
const appliances: CaseMoveInItem = { key: 'appliances', name: '冰箱、大型家電', waiting: ['系統櫃'], why: '櫃子好了再進。' }
const furniture: CaseMoveInItem = { key: 'furniture', name: '家具進場', on: '2027-03-22', hidden: true }
const start: CaseMoveIn = { shown: false, items: [internet, appliances, furniture], arrangements: [], progressToken: 'tok' }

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
    await waitFor(() => expect(sent()).toContainEqual({ url: '/api/cases/7/move-in/told', method: 'POST', body: undefined }))
  })

  it('follows the schedule and stays away while nothing can be said', async () => {
    const { fetch, rerender, container } = show({ shown: false, items: [appliances], arrangements: [], progressToken: '' })
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(container).toBeEmptyDOMElement())
    rerender([])
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  })

  const gas: CaseMoveInArrangement = { key: 'gas', name: '申請開通瓦斯', by: '2027-02-24', suggested: 21, doneOn: '2027-02-19' }
  const building: CaseMoveInArrangement = { key: 'building', name: '跟管委會登記搬家', by: '2027-03-03', suggested: 14 }
  const deposit: CaseMoveInArrangement = { key: 'deposit', name: '退裝潢保證金', by: '2027-03-10', suggested: 7, hidden: true, leftOut: 'deposit' }
  const withList: CaseMoveIn = { ...start, shown: true, arrangements: [gas, building, deposit] }

  it('shows what the client ticked and drops what this case does not need', async () => {
    const { sent } = show(withList)
    expect(await screen.findByText('業主辦好 1／2 件')).toBeInTheDocument()
    expect(screen.getByText('✓ 業主 2/19 打勾')).toBeInTheDocument()
    expect(screen.getByText('建議最晚 3/3（三）')).toBeInTheDocument()
    expect(screen.getByText('退裝潢保證金：押金分頁已經記了，由您去退。')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '看押金' })).toHaveAttribute('href', '/cases/7?tab=deposits')
    fireEvent.click(screen.getByRole('button', { name: '改跟管委會登記搬家' }))
    fireEvent.click(screen.getByRole('button', { name: '這案不用辦這件' }))
    await waitFor(() => expect(screen.queryByRole('form')).toBeNull())
    expect(sent()).toEqual([{ url: '/api/cases/7/move-in/arrangements/building', method: 'PUT', body: { name: '跟管委會登記搬家', daysBefore: null, hidden: true } }])
  })

  it('adds one more thing for the client to arrange, counted in days before moving', async () => {
    const { sent } = show(withList)
    fireEvent.click(await screen.findByRole('button', { name: '＋ 加一件要業主辦的事' }))
    fireEvent.change(screen.getByLabelText('要業主辦的事'), { target: { value: '申請停車位' } })
    fireEvent.change(screen.getByLabelText('搬家前幾天辦好'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: '加入' }))
    await waitFor(() => expect(sent()).toEqual([{ url: '/api/cases/7/move-in/arrangements', method: 'POST', body: { name: '申請停車位', daysBefore: 3, hidden: false } }]))
  })

  it('tells the client in LINE that the list has things to arrange', async () => {
    show(withList)
    fireEvent.click(await screen.findByRole('button', { name: '寫成 LINE 訊息' }))
    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('瓦斯、網路這些要您自己先辦的')
  })
})
