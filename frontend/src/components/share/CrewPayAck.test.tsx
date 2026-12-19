import type { ReactElement } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShareCrew, ShareView } from '../../api/types.ts'
import CrewPayAck from './CrewPayAck.tsx'
import CrewSignerBar from './CrewSignerBar.tsx'
import CrewSignerProvider from './CrewSignerProvider.tsx'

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

function json(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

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

describe('CrewPayAck', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('shows nothing without an agreed pay', () => {
    renderWithSigner(<CrewPayAck token="abc" crew={{ ...crew, pay: null }} onUpdated={() => {}} />)
    expect(screen.queryByRole('region')).toBeNull()
  })

  it('lets the crew agree to the pay with their name prefilled', async () => {
    const sent: unknown[] = []
    const agreed: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: { ...crew, pay: { agreed: 65000, claimed: 0, ack: { at: '2026-12-15T02:00:00Z', by: '阿明', amount: 65000 } } } }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        sent.push({ url: String(input), body: JSON.parse(String(init?.body)) })
        return json(agreed)
      }),
    )
    const onUpdated = vi.fn()
    renderWithSigner(<CrewPayAck token="abc" crew={{ ...crew, pay: { agreed: 65000, claimed: 0, ack: null } }} onUpdated={onUpdated} />)
    expect(screen.getByText('NT$ 65,000')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: '署名' })).toHaveTextContent('署名：阿明不是我，改名')
    fireEvent.click(screen.getByRole('button', { name: '工錢我同意' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(agreed))
    expect(sent).toEqual([{ url: '/api/share/abc/pay-ack', body: { name: '阿明', amount: 65000, perDay: false } }])
  })

  it('shows the agreement once the crew agreed to the current amount', () => {
    renderWithSigner(<CrewPayAck token="abc" crew={{ ...crew, pay: { agreed: 65000, claimed: 0, ack: { at: '2026-12-15T02:00:00Z', by: '明哥', amount: 65000 } } }} onUpdated={() => {}} />)
    expect(screen.getByText('✓ 明哥 12/15 已同意這個工錢')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '工錢我同意' })).toBeNull()
  })

  it('asks again when the designer changed the amount after the agreement', () => {
    renderWithSigner(<CrewPayAck token="abc" crew={{ ...crew, pay: { agreed: 70000, claimed: 0, ack: { at: '2026-12-15T02:00:00Z', by: '明哥', amount: 65000 } } }} onUpdated={() => {}} />)
    expect(screen.getByRole('status')).toHaveTextContent('工錢已改為 NT$ 70,000，請再確認（之前同意的是 NT$ 65,000）')
    expect(screen.getByRole('group', { name: '署名' })).toHaveTextContent('署名：明哥不是我，改名')
    expect(screen.getByRole('button', { name: '工錢我同意' })).toBeEnabled()
  })
  it('lets another person on the same phone change the name and remembers it for this link', async () => {
    const sent: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        sent.push(JSON.parse(String(init?.body)))
        return json({ kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew })
      }),
    )
    renderWithSigner(<CrewPayAck token="abc" crew={{ ...crew, pay: { agreed: 65000, claimed: 0, ack: null } }} onUpdated={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: '不是我，改名' }))
    fireEvent.change(screen.getByLabelText(/您的姓名/), { target: { value: ' 小明 ' } })
    fireEvent.click(screen.getByRole('button', { name: '工錢我同意' }))
    await vi.waitFor(() => expect(localStorage.getItem('crewSignerName:abc')).toBe('小明'))
    expect(sent).toEqual([{ name: '小明', amount: 65000, perDay: false }])
  })

  it('lets a day-rate crew agree to the rate per worker-day', async () => {
    const sent: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        sent.push({ url: String(input), body: JSON.parse(String(init?.body)) })
        return json({ kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew })
      }),
    )
    renderWithSigner(<CrewPayAck token="abc" crew={{ ...crew, labor: { dayRate: 2500, claimed: 0, days: [], ack: null } }} onUpdated={() => {}} />)
    expect(screen.getByRole('region', { name: '點工單價' })).toHaveTextContent('點工 每工 NT$ 2,500')
    fireEvent.click(screen.getByRole('button', { name: '工錢我同意' }))
    await vi.waitFor(() => expect(sent).toEqual([{ url: '/api/share/abc/pay-ack', body: { name: '阿明', amount: 2500, perDay: true } }]))
  })

  it('asks a day-rate crew again when the rate or the pay type changed', () => {
    const ack = { at: '2026-12-15T02:00:00Z', by: '阿土', amount: 2500, perDay: true }
    const { rerender } = renderWithSigner(<CrewPayAck token="abc" crew={{ ...crew, labor: { dayRate: 2500, claimed: 0, days: [], ack } }} onUpdated={() => {}} />)
    expect(screen.getByText('✓ 阿土 12/15 已同意這個工錢')).toBeInTheDocument()
    rerender(<CrewPayAck token="abc" crew={{ ...crew, labor: { dayRate: 2800, claimed: 0, days: [], ack } }} onUpdated={() => {}} />)
    expect(screen.getByRole('status')).toHaveTextContent('工錢已改為 點工每工 NT$ 2,800，請再確認（之前同意的是 點工每工 NT$ 2,500）')
    rerender(<CrewPayAck token="abc" crew={{ ...crew, pay: { agreed: 2500, claimed: 0, ack } }} onUpdated={() => {}} />)
    expect(screen.getByRole('status')).toHaveTextContent('工錢已改為 NT$ 2,500，請再確認（之前同意的是 點工每工 NT$ 2,500）')
  })
})
