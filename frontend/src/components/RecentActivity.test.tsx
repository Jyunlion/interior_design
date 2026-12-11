import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Activity } from '../api/types.ts'
import RecentActivity from './RecentActivity.tsx'

describe('RecentActivity', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists client replies with rejection reasons and links to the right tab', async () => {
    const activities: Activity[] = [
      { kind: 'change_order_rejected', caseId: 3, caseName: '王宅', title: '#2 全熱交換器', by: '王先生', at: '2026-12-10T03:00:00Z', detail: '預算不足' },
      { kind: 'client_request', caseId: 5, caseName: '陳宅', title: '想調整：主臥', by: '陳太太', at: '2026-12-09T05:00:00Z', detail: '加插座' },
      { kind: 'quote_confirmed', caseId: 4, caseName: '林宅', title: '第 1 版報價', by: '林小姐', at: '2026-12-09T03:00:00Z', detail: '' },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(activities), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <RecentActivity />
      </MemoryRouter>,
    )

    expect(await screen.findByText('王先生 退回了變更單 #2 全熱交換器')).toBeInTheDocument()
    expect(screen.getByText('原因：預算不足')).toBeInTheDocument()
    expect(screen.getByText('陳太太 提出 想調整：主臥').closest('a')).toHaveAttribute('href', '/cases/5?tab=changes')
    expect(screen.getByText('說明：加插座')).toBeInTheDocument()
    expect(screen.getByText('林小姐 確認了 第 1 版報價').closest('a')).toHaveAttribute('href', '/cases/4?tab=quotes')
  })
})
