import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, ConcealedPhotoGroup, RepairRequest } from '../../api/types.ts'
import CaseRepairs from './CaseRepairs.tsx'

const groups: ConcealedPhotoGroup[] = [
  { source: 'crew', id: 1, trade: '水電', crewName: '阿明', name: '給水管走向', takenOn: '2026-12-10', photoIds: [31, 32] },
  { source: 'site_log', id: 1, trade: '', crewName: '', name: '浴室防水第二道\n明天試水', takenOn: '2026-12-12', photoIds: [40] },
]
const repair = { id: 2, status: 'open', location: '浴室', description: '牆面滲水', reporter: '林小姐', createdAt: '2027-03-01T02:00:00Z', photoIds: [] } as unknown as RepairRequest

function stub(repairs: RepairRequest[]) {
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(new Response(JSON.stringify(String(input).endsWith('/concealed-photos') ? groups : repairs), { status: 200, headers: { 'Content-Type': 'application/json' } }))))
}

describe('concealed photos beside a repair', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('groups the photos by item so the designer can look before opening the wall', async () => {
    stub([repair])
    render(<CaseRepairs caseData={{ id: 7, name: '林宅' } as Case} onChanged={() => undefined} />)
    expect(await screen.findByText('・2 項 3 張')).toBeInTheDocument()
    expect(screen.getAllByRole('img', { name: '水電・給水管走向照片', hidden: true })).toHaveLength(2)
    expect(screen.getByRole('region', { name: '浴室防水第二道', hidden: true })).toHaveTextContent('施工日誌')
  })

  it('stays away when nobody reported a repair', async () => {
    stub([])
    const { container } = render(<CaseRepairs caseData={{ id: 7, name: '林宅' } as Case} onChanged={() => undefined} />)
    await new Promise((done) => setTimeout(done, 20))
    expect(container).not.toHaveTextContent('隱蔽工程照片')
  })
})
