import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShareCrew, ShareView } from '../../api/types.ts'
import CrewView from './CrewView.tsx'

const base: ShareCrew = {
  trade: '水電',
  crewName: '阿明',
  startsOn: '2026-12-14',
  endsOn: '2026-12-16',
  note: '',
  siteRules: '',
  confirmedAt: '2026-12-10T02:00:00Z',
  confirmedBy: '阿明',
  doneAt: null,
  doneBy: '',
  doneNote: '',
  unfinished: [],
  photoIds: [],
  drawings: [],
  reschedule: null,
  neighbors: [],
  work: { hasConfirmedQuote: false, items: [] },
  pay: { agreed: 65000, claimed: 20000 },
}

function Harness() {
  const [crew, setCrew] = useState(base)
  return <CrewView token="abc" crew={crew} address="" onUpdated={(view) => view.kind === 'crew' && view.crew && setCrew(view.crew)} />
}

function stubDone(after: ShareCrew) {
  const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: after }
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(view), { status: 200, headers: { 'Content-Type': 'application/json' } }))))
}

describe('CrewView finish and claim', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('prompts for the remaining amount after a full finish report', async () => {
    const after = { ...base, doneAt: '2026-12-16T08:00:00Z', doneBy: '阿明' }
    stubDone(after)
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: '做完了，回報完工' }))
    fireEvent.click(screen.getByRole('button', { name: '送出完工回報' }))
    expect(await screen.findByText('要一起請款嗎？還可請 NT$ 45,000')).toBeInTheDocument()
  })

  it('does not prompt when items were left unfinished', async () => {
    const after = { ...base, doneAt: '2026-12-16T08:00:00Z', doneBy: '阿明', unfinished: [{ key: 'quote:1:0', name: '插座', changeOrderNumber: 0 }] } as ShareCrew
    stubDone(after)
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: '做完了，回報完工' }))
    fireEvent.click(screen.getByRole('button', { name: '送出完工回報' }))
    await screen.findByText(/已於 .* 回報完工/)
    expect(screen.queryByText(/要一起請款嗎/)).toBeNull()
  })
})
