import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PaymentMilestone } from '../api/types.ts'
import type { StudioGate } from '../lib/useStudioGate.ts'
import CombinedPaymentRequest from './CombinedPaymentRequest.tsx'

const gate: StudioGate = { kind: 'payment', guard: (action) => action(), gaps: [], unasked: [], dismiss: () => undefined, asked: 0, skip: () => undefined, needs: [], checking: false, failed: false, retry: () => undefined, skipCheck: () => undefined }

const items = [
  { milestoneId: 11, name: '第 2 期', amount: 300000 },
  { milestoneId: 12, name: '第 3 期', amount: 250000 },
]

function requested(id: number, name: string, amount: number): PaymentMilestone {
  return {
    id, caseId: 4, position: id, name, label: `工程款（${name}）`, amount, requestedAt: '2026-12-19T02:00:00Z', paidAt: null, paidRecordedAt: null,
    paidAmount: 0, receiptNo: '', status: 'requested', shareToken: `tok${id}`, adjustments: [],
  }
}

function stubRequests(failOn?: number) {
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      const id = Number(url.split('/payments/')[1]?.split('/')[0])
      if (id === failOn) {
        return Promise.resolve(new Response(JSON.stringify({ error: '報價還沒確認' }), { status: 409, headers: { 'Content-Type': 'application/json' } }))
      }
      const item = items.find((i) => i.milestoneId === id)!
      return Promise.resolve(new Response(JSON.stringify(requested(id, item.name, item.amount)), { headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return calls
}

function lineText(): string {
  const href = screen.getByRole('link', { name: /傳到 LINE/ }).getAttribute('href') ?? ''
  return new URL(href).searchParams.get('text') ?? ''
}

describe('CombinedPaymentRequest', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('confirms, requests each installment through its own request and writes one LINE message', async () => {
    const calls = stubRequests()
    const onRequested = vi.fn()
    render(<CombinedPaymentRequest caseName="王宅" clientName="王小姐" items={items} gate={gate} onRequested={onRequested} />)

    fireEvent.click(screen.getByRole('button', { name: /^王宅一起請款（2 期）NT\$ [\d,]+$/ }))
    expect(calls).toEqual([])
    expect(screen.getByRole('group', { name: '王宅一起請款' })).toHaveTextContent('NT$ 550,000')
    fireEvent.click(screen.getByRole('button', { name: '確定請款 2 期' }))

    expect(await screen.findByText('已請款 2 期，共 NT$ 550,000，傳一則給業主')).toBeInTheDocument()
    expect(calls).toEqual(['POST /api/payments/11/request', 'POST /api/payments/12/request'])
    expect(onRequested).toHaveBeenCalledWith([expect.objectContaining({ id: 11 }), expect.objectContaining({ id: 12 })])
    const text = lineText()
    expect(text).toContain('王小姐您好，「王宅」以下 2 期一起請款，共 NT$ 550,000：')
    expect(text).toContain(`・工程款（第 2 期） NT$ 300,000，明細：\n${window.location.origin}/s/tok11`)
    expect(text).toContain(`・工程款（第 3 期） NT$ 250,000，明細：\n${window.location.origin}/s/tok12`)
  })

  it('cancels without requesting anything', () => {
    const calls = stubRequests()
    render(<CombinedPaymentRequest caseName="王宅" clientName="" items={items} gate={gate} />)
    fireEvent.click(screen.getByRole('button', { name: /^王宅一起請款（2 期）NT\$ [\d,]+$/ }))
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.getByRole('button', { name: /^王宅一起請款（2 期）NT\$ [\d,]+$/ })).toBeInTheDocument()
    expect(calls).toEqual([])
  })

  it('stops at a failed installment and still offers the ones already requested', async () => {
    stubRequests(12)
    render(<CombinedPaymentRequest caseName="王宅" clientName="" items={items} gate={gate} />)
    fireEvent.click(screen.getByRole('button', { name: /^王宅一起請款（2 期）NT\$ [\d,]+$/ }))
    fireEvent.click(screen.getByRole('button', { name: '確定請款 2 期' }))

    expect(await screen.findByText('已請款 1 期，共 NT$ 300,000，傳一則給業主')).toBeInTheDocument()
    expect(screen.getByText(/「第 3 期」沒有請款成功.*前面已請款的 1 期可以先傳給業主/)).toBeInTheDocument()
    expect(lineText()).not.toContain('第 3 期')
  })

  it('waits for the studio gate before confirming', () => {
    const guard = vi.fn()
    render(<CombinedPaymentRequest caseName="王宅" clientName="" items={items} gate={{ ...gate, guard }} />)
    fireEvent.click(screen.getByRole('button', { name: /^王宅一起請款（2 期）NT\$ [\d,]+$/ }))
    expect(guard).toHaveBeenCalledOnce()
    expect(screen.queryByRole('button', { name: '確定請款 2 期' })).toBeNull()
  })
})
