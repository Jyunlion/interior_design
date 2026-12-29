import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AirconLine, ClientAircons, ShareQuestions, ShareView } from '../../api/types.ts'
import AirconsView from './AirconsView.tsx'

const line = (id: number, space: string, change: Partial<AirconLine> = {}): AirconLine => ({
  id, space, kind: '壁掛式', place: '窗戶上方', quantity: 1, coolingW: 2800, outdoor: '後陽台', drain: '自然排水', power: '220V 專用迴路', alsoCools: '', westSun: false, topFloor: false, note: '', clientNote: '', addedByClient: false, ...change,
})
const bedroom = line(1, '主臥')
const living = line(2, '客廳', { place: '' })
const waiting = (lines: AirconLine[]): ClientAircons => ({ lines, awaiting: true, seen: 'v1', confirmed: null })
const nobodyAsked: ShareQuestions = { canAsk: true, items: [] }

function show(aircons: ClientAircons, questions = nobodyAsked) {
  function Harness() {
    const [view, setView] = useState({ aircons, questions } as ShareView)
    return <AirconsView token="tok" aircons={view.aircons!} questions={view.questions} onUpdated={setView} />
  }
  render(<Harness />)
}

describe('a client list with open rows', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.unstubAllGlobals())

  it('names the open row and lets the client confirm the others only', () => {
    show(waiting([bedroom, living]))
    expect(screen.getByText('還有 1 項沒定')).toBeInTheDocument()
    expect(screen.getByText('客廳：壁掛式的室內機位置還沒定。')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: '客廳' })).getByText('還沒定')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: '主臥' })).queryByText('還沒定')).toBeNull()
    expect(screen.getByRole('button', { name: '確認定好的 1 項' })).toHaveClass('button--primary')
    expect(screen.queryByRole('button', { name: '確認這份冷氣配置表' })).toBeNull()
  })

  it('marks every row that takes a note, and says when it already has one', () => {
    show(waiting([bedroom, line(3, '主臥', { clientNote: '安靜一點' })]))
    expect(screen.getByText('＋ 備註')).toBeInTheDocument()
    expect(screen.getByText('改備註')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^寫備註：主臥/ }))
    expect(screen.getByText('收起')).toBeInTheDocument()
  })

  it('offers no confirmation when nothing is decided', () => {
    show(waiting([living]))
    expect(screen.getByRole('heading', { name: '冷氣配置表' })).toBeInTheDocument()
    expect(screen.getByText('這份還沒定好，先給您看')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /確認/ })).toBeNull()
    expect(screen.queryByText(/最下面的確認/)).toBeNull()
    expect(screen.getByRole('button', { name: '這份還要改，請設計師修改' })).toHaveClass('button--secondary')
  })

  it('keeps the open row out of what was confirmed', () => {
    show({ lines: [bedroom, living], awaiting: false, seen: 'v1', confirmed: { version: 1, lines: [bedroom, living], confirmedAt: '2026-12-22T03:00:00Z', confirmedBy: '王太太' } })
    expect(screen.getByRole('status')).toHaveTextContent(/確認了定好的 1 項。還有 1 項沒定（客廳：壁掛式的室內機位置），不算在內/)
  })

  it('asks a question without sending the list back', async () => {
    const aircons = waiting([bedroom])
    const sent: { url: string; body: unknown }[] = []
    const asked = { id: 9, caseId: 7, location: '', description: '會不會很吵？', requester: '王太太', status: 'received', reply: '', changeOrderId: null, createdAt: '2026-12-22T03:00:00Z', resolvedAt: null, photoIds: [], sourceKind: 'aircons' }
    vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit) => {
      sent.push({ url, body: JSON.parse(String(init.body)) })
      return Promise.resolve(new Response(JSON.stringify({ aircons, questions: { canAsk: true, items: [asked] } }), { status: 201, headers: { 'Content-Type': 'application/json' } }))
    }))
    show(aircons)
    fireEvent.click(screen.getByRole('button', { name: '先問設計師，不退回清單' }))
    fireEvent.change(screen.getByLabelText('想問什麼'), { target: { value: '會不會很吵？' } })
    fireEvent.change(screen.getAllByLabelText('您的姓名').at(-1)!, { target: { value: '王太太' } })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    await waitFor(() => expect(screen.getByText('設計師已收到，回覆會寫在這裡。')).toBeInTheDocument())
    expect(sent).toEqual([{ url: '/api/share/tok/requests', body: { location: '', description: '會不會很吵？', name: '王太太', photoIds: [] } }])
    expect(screen.getByRole('button', { name: '確認這份冷氣配置表' })).toBeInTheDocument()
  })
})
