import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StopNotice } from '../api/types.ts'
import { completeStudio } from '../test/studio.ts'
import PreBreakBilling from './PreBreakBilling.tsx'

const notice: Pick<StopNotice, 'cases' | 'billing'> = {
  cases: [
    { caseId: 1, name: '林宅', clientName: '林小姐', clientSentAt: null, crews: [] },
    { caseId: 2, name: '陳宅', clientName: '', clientSentAt: null, crews: [] },
  ],
  billing: [
    { milestoneId: 31, caseId: 1, name: '開工款', ordinal: 1, amount: 300000, readyNow: true, readyOn: '2026-12-01', triggerKind: 'quote_confirmed' },
    { milestoneId: 32, caseId: 1, name: '水電完工', ordinal: 2, amount: 200000, readyNow: true, readyOn: '2026-12-10', triggerKind: 'trade_done', trade: '水電' },
    { milestoneId: 33, caseId: 1, name: '木作進場', ordinal: 3, amount: 250000, readyNow: false, readyOn: '2027-01-10', triggerKind: 'trade_start', trade: '木作' },
    { milestoneId: 41, caseId: 2, name: '開工款', ordinal: 1, amount: 100000, readyNow: true, readyOn: '2026-12-01', triggerKind: 'quote_confirmed' },
  ],
}

function json(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

describe('PreBreakBilling', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('offers one combined request per case with two or more installments billable now', async () => {
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        calls.push(`${init?.method ?? 'GET'} ${url}`)
        const id = Number(url.split('/payments/')[1]?.split('/')[0])
        if (url.endsWith('/receivables')) {
          return json({ receivables: [{ milestoneId: 30, caseId: 1, amount: 45000, status: 'requested' }, { milestoneId: 40, caseId: 2, amount: 7000, status: 'requested' }] })
        }
        if (!id) {
          return json(completeStudio)
        }
        const item = notice.billing.find((b) => b.milestoneId === id)!
        return json({ id, name: item.name, amount: item.amount, paidAmount: 0, status: 'requested', dueOn: null, requestedAt: '2026-12-19T00:00:00Z', shareToken: `tok${id}` })
      }),
    )
    render(
      <MemoryRouter>
        <PreBreakBilling notice={notice} />
      </MemoryRouter>,
    )

    expect(screen.queryByRole('button', { name: /陳宅一起請款/ })).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: /^林宅一起請款（2 期）NT\$ [\d,]+$/ }))
    fireEvent.click(await screen.findByRole('button', { name: '確定請款 2 期' }))

    expect(await screen.findByText('已請款 2 期，共 NT$ 500,000，傳一則給業主')).toBeInTheDocument()
    expect(calls.filter((c) => c.startsWith('POST'))).toEqual(['POST /api/payments/31/request', 'POST /api/payments/32/request'])
    expect(screen.getAllByText('已一起請款')).toHaveLength(2)
    expect(screen.getAllByRole('link', { name: /傳到 LINE/ })).toHaveLength(1)
    expect(screen.getByRole('button', { name: /^請款 NT\$ [\d,]+：陳宅第 1 期$/ })).toBeInTheDocument()
    const text = new URL(screen.getByRole('link', { name: '傳到 LINE：2 期請款' }).getAttribute('href') ?? '').searchParams.get('text') ?? ''
    expect(text).toContain('林小姐您好，「林宅」以下 2 期一起請款，共 NT$ 500,000：')
    expect(text).toContain('連同其他還沒付的，這次共要付 NT$ 545,000。')

    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    expect(screen.queryByRole('link', { name: '傳到 LINE：2 期請款' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /^請款 NT\$ [\d,]+：陳宅第 1 期$/ }))
    const single = await screen.findByRole('link', { name: /^傳到 LINE/ })
    expect(new URL(single.getAttribute('href') ?? '').searchParams.get('text')).toContain('連同其他還沒付的，這次共要付 NT$ 107,000')
  })
})
