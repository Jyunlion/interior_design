import type { ReactElement } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShareCrew, ShareView } from '../../api/types.ts'
import CrewLabor from './CrewLabor.tsx'
import CrewSignerBar from './CrewSignerBar.tsx'
import CrewSignerProvider from './CrewSignerProvider.tsx'

const crew: ShareCrew = {
  trade: '泥作',
  crewName: '阿土',
  startsOn: '2026-11-24',
  endsOn: '2026-12-05',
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

const labor = { dayRate: 2500, claimed: 0, days: [{ workOn: '2026-11-30', workers: 2, note: '貼磚' }] }

type CrewElement = ReactElement<{ token: string; crew: ShareCrew }>

function withSigner(ui: CrewElement) {
  return (
    <CrewSignerProvider token={ui.props.token} crew={ui.props.crew}>
      <CrewSignerBar />
      {ui}
    </CrewSignerProvider>
  )
}

function renderWithSigner(ui: CrewElement) {
  const result = render(withSigner(ui))
  return { ...result, rerender: (next: CrewElement) => result.rerender(withSigner(next)) }
}

describe('CrewLabor', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T03:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('shows nothing for a lump-sum schedule', () => {
    renderWithSigner(<CrewLabor token="abc" crew={{ ...crew, labor: null }} onUpdated={() => {}} />)
    expect(screen.queryByRole('region')).toBeNull()
  })

  it('reports today with the stepper and shows the totals', async () => {
    const sent: unknown[] = []
    const updated: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: { ...crew, labor } }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        sent.push({ url: String(input), body: JSON.parse(String(init?.body)) })
        return Promise.resolve(new Response(JSON.stringify(updated), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    const onUpdated = vi.fn()
    renderWithSigner(<CrewLabor token="abc" crew={{ ...crew, labor }} onUpdated={onUpdated} />)
    expect(screen.getByText(/已出工 1 天/)).toHaveTextContent('已出工 1 天・共 2 工・應計 NT$ 5,000')
    expect(screen.getByRole('button', { name: '今天' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '多一人' }))
    fireEvent.click(screen.getByRole('button', { name: '多一人' }))
    fireEvent.click(screen.getByRole('button', { name: '回報今天出工 3 人' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(updated))
    expect(sent).toEqual([{ url: '/api/share/abc/labor-days', body: { name: '阿土', workOn: '2026-12-01', workers: 3, note: '' } }])
  })

  it('offers only days from the start date and waits for a start date in the future', () => {
    const { unmount } = renderWithSigner(<CrewLabor token="abc" crew={{ ...crew, startsOn: '2026-11-29', labor }} onUpdated={() => {}} />)
    const days = screen.getByRole('group', { name: '哪一天' })
    expect(Array.from(days.querySelectorAll('button')).map((button) => button.textContent)).toEqual(['今天', '昨天 ✓2', '11/29'])
    unmount()
    renderWithSigner(<CrewLabor token="abc" crew={{ ...crew, startsOn: '2026-12-03', labor: { ...labor, days: [] } }} onUpdated={() => {}} />)
    expect(screen.getByText('進場日 12/3 起才能回報出工。')).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: '回報出工人數' })).not.toBeInTheDocument()
  })

  it('drops the before-start hint once the crew reported done early', () => {
    renderWithSigner(<CrewLabor token="abc" crew={{ ...crew, startsOn: '2026-12-03', doneAt: '2026-12-01T02:00:00Z', doneBy: '阿土', labor: { ...labor, days: [] } }} onUpdated={() => {}} />)
    expect(screen.queryByText(/起才能回報出工/)).toBeNull()
    expect(screen.queryByRole('region', { name: '出工回報' })).toBeNull()
  })

  it('signs with the name remembered for this link instead of asking every time', async () => {
    const sent: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        sent.push(JSON.parse(String(init?.body)))
        return Promise.resolve(new Response(JSON.stringify({ kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: { ...crew, labor } }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    localStorage.setItem('crewSignerName:abc', '阿土的兒子')
    renderWithSigner(<CrewLabor token="abc" crew={{ ...crew, labor }} onUpdated={() => {}} />)
    expect(screen.queryByLabelText(/您的姓名/)).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: '署名' })).toHaveTextContent('署名：阿土的兒子不是我，改名')
    fireEvent.click(screen.getByRole('button', { name: '回報今天出工 1 人' }))
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ name: '阿土的兒子' })
  })

  it('asks for a name at the top of the page when none is known', () => {
    renderWithSigner(<CrewLabor token="abc" crew={{ ...crew, crewName: '', labor }} onUpdated={() => {}} />)
    expect(screen.getAllByLabelText(/您的姓名/)).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '回報今天出工 1 人' }))
    expect(screen.getByText('請先在最上面填您的姓名')).toBeInTheDocument()
    expect(screen.getByLabelText(/您的姓名/)).toHaveValue('')
    expect(screen.getByLabelText(/您的姓名/)).toHaveFocus()
  })

  it('loads a reported day to fix it', () => {
    renderWithSigner(<CrewLabor token="abc" crew={{ ...crew, labor }} onUpdated={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: '昨天 ✓2' }))
    expect(screen.getByLabelText('備註（選填）')).toHaveValue('貼磚')
    expect(screen.getByRole('button', { name: '昨天改成 2 人' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '少一人' })).toBeEnabled()
  })
})
