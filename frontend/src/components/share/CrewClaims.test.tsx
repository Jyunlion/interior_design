import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShareCrew, ShareCrewClaim, ShareView } from '../../api/types.ts'
import CrewClaims from './CrewClaims.tsx'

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

const claim: ShareCrewClaim = {
  id: 1,
  amount: 36000,
  description: '全室配管第一期',
  claimant: '阿明',
  status: 'pending',
  returnReason: '',
  createdAt: '2026-12-10T02:00:00Z',
  resolvedAt: null,
  photoIds: [],
}

function json(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

describe('CrewClaims', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows each claim with its status and the return reason', () => {
    const claims: ShareCrewClaim[] = [
      claim,
      { ...claim, id: 2, amount: 800, status: 'returned', returnReason: '材料已含在第一期' },
      { ...claim, id: 3, amount: 5000, status: 'paid' },
      { ...claim, id: 4, amount: 1200, status: 'recorded' },
    ]
    render(<CrewClaims token="abc" crew={{ ...crew, claims }} onUpdated={() => {}} />)
    expect(screen.getByText('1 筆待核對')).toBeInTheDocument()
    expect(screen.getByText('NT$ 36,000')).toBeInTheDocument()
    expect(screen.getByText('待核對')).toBeInTheDocument()
    expect(screen.getByText('退回')).toBeInTheDocument()
    expect(screen.getByText('退回原因：材料已含在第一期')).toBeInTheDocument()
    expect(screen.getByText('已付款')).toBeInTheDocument()
    expect(screen.getByText('已記帳')).toBeInTheDocument()
  })

  it('checks the amount and sends the claim', async () => {
    const bodies: unknown[] = []
    const updated: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: { ...crew, claims: [claim] } }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        expect(String(input)).toContain('/share/abc/crew-claims')
        bodies.push(JSON.parse(String(init?.body)))
        return json(updated, 201)
      }),
    )
    const onUpdated = vi.fn()
    render(<CrewClaims token="abc" crew={crew} onUpdated={onUpdated} />)

    fireEvent.click(screen.getByRole('button', { name: '回報請款' }))
    fireEvent.change(screen.getByLabelText('這次要請多少（NT$）'), { target: { value: '12.5' } })
    fireEvent.change(screen.getByLabelText('明細'), { target: { value: '配管' } })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師核對' }))
    expect(await screen.findByText('請輸入要請的金額（整數元）')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('這次要請多少（NT$）'), { target: { value: '36,000' } })
    fireEvent.change(screen.getByLabelText('明細'), { target: { value: ' 全室配管第一期 ' } })
    expect(screen.getByLabelText('您的姓名')).toHaveValue('阿明')
    fireEvent.click(screen.getByRole('button', { name: '送給設計師核對' }))

    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(updated))
    expect(bodies).toEqual([{ name: '阿明', amount: 36000, description: '全室配管第一期', photoIds: [] }])
  })
})
