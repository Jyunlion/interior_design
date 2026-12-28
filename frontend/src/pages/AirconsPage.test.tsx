import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Aircon } from '../api/types.ts'
import { blankAircon } from '../lib/aircons.ts'
import AirconsPage from './AirconsPage.tsx'

const master: Aircon = { ...blankAircon('主臥'), id: 1, place: '床尾上方', coolingW: 3600, outdoor: '後陽台', drain: '自然排水', clientNote: '', addedByClient: false, needsReview: false, createdAt: '' }
const areas = [{ space: '主臥', areaCm2: 165000, heightCm: 280 }, { space: '客廳', areaCm2: 330000, heightCm: 280 }]
const list = { aircons: [master], areas, circuits: [{ space: '主臥', quantity: 1 }], wiringListed: true, awaiting: true, confirmations: [], shareToken: '', sentAt: null, rooms: ['主臥', '客廳', '書房'] }

function showPage(shown: object = list, requests: object[] = []) {
  const sent: { url: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST' || init?.method === 'PUT') {
        sent.push({ url, body: JSON.parse(String(init.body ?? null)) })
      }
      const body = url.includes('/aircons') ? shown : url.endsWith('/client-requests') ? requests : url.endsWith('/cases/7') ? { id: 7, name: '陳宅', clientName: '' } : []
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={['/cases/7/aircons']}>
      <Routes>
        <Route path="/cases/:caseId/aircons" element={<AirconsPage />} />
      </Routes>
    </MemoryRouter>,
  )
  return sent
}

const room = (name: string) => screen.findByRole('region', { name })

async function openComposer() {
  fireEvent.click(await screen.findByRole('button', { name: '＋ 加一台冷氣' }))
  const composer = screen.getByRole('region', { name: '加冷氣' })
  return { composer, press: (name: string) => fireEvent.click(within(composer).getByRole('button', { name })) }
}

describe('AirconsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('estimates the size from the measured area and the conditions, and adds a unit with a few taps', async () => {
    const sent = showPage()
    const { composer, press } = await openComposer()
    fireEvent.click(within(within(composer).getByRole('group', { name: '空間' })).getByRole('button', { name: '客廳' }))
    expect(within(composer).getByText('大約要 5.2–6.4 kW')).toBeInTheDocument()
    expect(within(composer).getByText('怎麼算的')).toBeInTheDocument()
    press('西曬')
    expect(within(composer).getByText('大約要 5.7–7.7 kW')).toBeInTheDocument()
    press('6.3 kW')
    press('窗戶上方')
    press('加入清單')
    await waitFor(() => expect(within(composer).getByText('已加入：客廳：壁掛式（窗戶上方） 1 台')).toBeInTheDocument())
    expect(sent[0].body).toEqual({ aircons: [{ space: '客廳', kind: '壁掛式', place: '窗戶上方', quantity: 1, coolingW: 6300, outdoor: '後陽台', drain: '自然排水', power: '220V 專用迴路', alsoCools: '', westSun: true, topFloor: false, note: '' }] })
  })

  it('says so when a room is not measured, and reads what is typed as kW', async () => {
    const sent = showPage()
    const { composer, press } = await openComposer()
    press('書房')
    expect(within(composer).getByText('量了這個空間的長寬，這裡會估大概要多大。')).toBeInTheDocument()
    fireEvent.change(within(composer).getByLabelText('冷房能力（kW）'), { target: { value: '3100' } })
    expect(within(composer).getByText('單位是 kW。3100 kcal/h 約 3.6 kW')).toBeInTheDocument()
    fireEvent.change(within(composer).getByLabelText('冷房能力（kW）'), { target: { value: '2.8' } })
    press('加入清單')
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].body).toMatchObject({ aircons: [{ space: '書房', coolingW: 2800 }] })
  })

  it('shows the estimate next to what is listed, and what is still open', async () => {
    showPage({ ...list, aircons: [{ ...master, coolingW: 2200 }, { ...master, id: 2, space: '書房', drain: '' }] })
    expect(await room('主臥')).toHaveTextContent(/可能太小估 2\.6–3\.2 kW，表上 2\.2 kW/)
    expect(within(await room('書房')).getByRole('link', { name: '還沒量書房的長寬，量了才能估要多大' })).toHaveAttribute('href', '/cases/7/measurements')
    fireEvent.click(screen.getByRole('button', { name: /1 項排水未定/ }))
    expect(within(await room('書房')).getByRole('button', { name: /^壁掛式 床尾上方/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('marks a missing place on the indoor unit, not on the outdoor one', async () => {
    showPage({ ...list, aircons: [{ ...master, place: '' }] })
    const row = await room('主臥')
    expect(within(row).getByText('室內機位置未定')).toHaveClass('text-warning')
    expect(within(row).getByText(/室外機在後陽台/)).not.toHaveClass('text-warning')
  })

  it('tells the client how many rows are open and what to confirm', async () => {
    const links = { ...list, shareToken: 'tok', aircons: [master, { ...master, id: 2, space: '客廳', place: '' }] }
    showPage(links)
    fireEvent.click(await screen.findByRole('button', { name: '傳給業主確認' }))
    const message = decodeURIComponent((await screen.findByRole('link', { name: '傳到 LINE' })).getAttribute('href') ?? '')
    expect(message).toContain('冷氣配置表先給您看：1 項定好了，還有 1 項沒定（客廳：壁掛式的室內機位置）')
    expect(message).toContain('定好的沒問題請按確認，沒定的等我定好再傳給您確認')
    expect(message).not.toContain('都排好了')
  })

  it('shows what the client asked about this list', async () => {
    showPage(list, [{ id: 9, caseId: 7, location: '', description: '會不會很吵？', requester: '王太太', status: 'received', reply: '', changeOrderId: null, createdAt: '2026-12-22T03:00:00Z', resolvedAt: null, photoIds: [], sourceKind: 'aircons', sourceId: 7 }])
    expect(await screen.findByText('會不會很吵？')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '回覆業主' })).toBeInTheDocument()
  })

  it('says which rooms lack a dedicated circuit in the outlet list, and adds it there with one tap', async () => {
    const sent = showPage({ ...list, circuits: [] })
    const notice = await screen.findByText('1 個空間的冷氣專用迴路，兩張表寫的不一樣')
    expect(notice).toBeInTheDocument()
    expect(screen.getByText('主臥：冷氣要 1 迴，開關插座表沒有')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '補進開關插座表' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toEqual({ url: '/api/cases/7/outlets', body: { outlets: [{ space: '主臥', kind: '專用迴路', quantity: 1, heightCm: 220, purpose: '冷氣', note: '' }] } })
  })

  it('stays quiet about circuits until there is an outlet list, and when both agree', async () => {
    showPage({ ...list, circuits: [], wiringListed: false })
    await room('主臥')
    expect(screen.queryByText(/兩張表寫的不一樣/)).toBeNull()
  })

  it('opens what the client wished for as a usual unit', async () => {
    const wish = { ...master, ...blankAircon('書房'), kind: '業主想加', power: '', id: 2, place: '下午很熱', addedByClient: true, needsReview: true }
    const sent = showPage({ ...list, aircons: [master, wish] })
    fireEvent.click(within(await room('書房')).getByRole('button', { name: /下午很熱.*點開填種類和位置/ }))
    const panel = (await room('書房')).querySelector<HTMLElement>('#item-2')!
    fireEvent.click(within(panel).getByRole('button', { name: '窗型' }))
    expect(within(panel).queryByLabelText('室外機位置')).toBeNull()
    fireEvent.click(within(panel).getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ url: '/api/aircons/2', body: { space: '書房', kind: '窗型', place: '', outdoor: '', drain: '', note: '下午很熱' } })
  })
})
