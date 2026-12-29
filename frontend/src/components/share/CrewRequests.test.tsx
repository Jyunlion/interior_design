import type { ReactElement } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShareCrew, ShareCrewRequest, ShareView } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import CrewRequests from './CrewRequests.tsx'
import CrewSignerProvider from './CrewSignerProvider.tsx'
import { addDays } from '../../lib/dateText.ts'

const crew: ShareCrew = {
  trade: '水電',
  crewName: '阿明',
  startsOn: '2026-12-14',
  endsOn: '2026-12-16',
  note: '',
  siteRules: '',
  confirmedAt: null,
  confirmedBy: '',
  doneAt: null,
  doneBy: '',
  doneNote: '',
  unfinished: [],
  photoIds: [],
  drawings: [],
  reschedule: null,
  neighbors: [],
  work: { hasConfirmedQuote: false, items: [] },
}

const handled: ShareCrewRequest = {
  id: 1,
  item: '矽利康白色',
  quantity: '2 條',
  neededOn: '',
  requester: '阿明',
  status: 'handled',
  reply: '下午送到',
  createdAt: '2026-12-10T02:00:00Z',
  handledAt: '2026-12-10T04:00:00Z',
  photoIds: [],
}

function json(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

type CrewElement = ReactElement<{ token: string; crew: ShareCrew }>

function withSigner(ui: CrewElement) {
  return (
    <CrewSignerProvider token={ui.props.token} crew={ui.props.crew}>
      {ui}
    </CrewSignerProvider>
  )
}

function renderWithSigner(ui: CrewElement) {
  const result = render(withSigner(ui))
  return { ...result, rerender: (next: CrewElement) => result.rerender(withSigner(next)) }
}

describe('CrewRequests', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows the crew their own requests and the designer reply', () => {
    renderWithSigner(<CrewRequests token="abc" crew={{ ...crew, requests: [handled] }} onUpdated={() => {}} />)
    expect(screen.getByText('矽利康白色（2 條）')).toBeInTheDocument()
    expect(screen.getByText('設計師已處理')).toBeInTheDocument()
    expect(screen.getByText('設計師回覆：下午送到')).toBeInTheDocument()
    expect(screen.getByText('1 項')).toBeInTheDocument()
  })

  it('sends a quick-pick request with quantity and needed-by date', async () => {
    const bodies: unknown[] = []
    const updated: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew }
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)))
        return json(updated, 201)
      }),
    )
    const onUpdated = vi.fn()
    renderWithSigner(<CrewRequests token="abc" crew={crew} onUpdated={onUpdated} />)

    fireEvent.click(screen.getByRole('button', { name: '回報缺料或要準備的東西' }))
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    expect(await screen.findByText('請點一個快選或寫要什麼')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '材料不夠' }))
    fireEvent.change(screen.getByLabelText('要什麼（品名、規格）'), { target: { value: ' 4 分  PVC 管 ' } })
    fireEvent.change(screen.getByLabelText('數量（選填）'), { target: { value: '20 支' } })
    fireEvent.click(screen.getByRole('button', { name: '明天' }))
    expect(screen.queryByLabelText('您的姓名')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))

    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(updated, '✓ 已告訴設計師，處理好會寫在「叫料」'))
    expect(bodies[0]).toEqual({ name: '阿明', item: '材料不夠：4 分 PVC 管', quantity: '20 支', neededOn: addDays(todayInTaipei(), 1), photoIds: [] })
    expect(await screen.findByRole('button', { name: '回報缺料或要準備的東西' })).toBeInTheDocument()
  })
})
