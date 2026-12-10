import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case } from '../../api/types.ts'
import PaymentsTab from './PaymentsTab.tsx'

const caseData = { id: 4, name: '王宅', clientName: '王小姐', summary: { contractTotal: 100000, paidTotal: 0 } } as Case

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('PaymentsTab milestone editor', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('removes a milestone and puts the balance on the last one', async () => {
    let saved: unknown = null
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          saved = JSON.parse(String(init.body))
          return Promise.resolve(jsonResponse({ milestones: [], suggested: [] }))
        }
        return Promise.resolve(
          jsonResponse({
            milestones: [],
            suggested: [
              { name: '簽約', amount: 30000 },
              { name: '中期', amount: 40000 },
              { name: '完工', amount: 30000 },
            ],
          }),
        )
      }),
    )
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: '刪除第 2 期' }))
    expect(screen.getByText(/合計 NT\$ 60,000/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '差額補到最後一期' }))
    expect((screen.getByLabelText('第 2 期金額') as HTMLInputElement).value).toBe('70000')
    expect(screen.queryByRole('button', { name: '差額補到最後一期' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '儲存節點' }))
    await vi.waitFor(() =>
      expect(saved).toEqual({
        milestones: [
          { name: '簽約', amount: 30000 },
          { name: '完工', amount: 70000 },
        ],
      }),
    )
  })
})
