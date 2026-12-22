import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ShareCrew } from '../../api/types.ts'
import CrewView from './CrewView.tsx'

const base: ShareCrew = {
  trade: '磁磚', crewName: '阿磚', startsOn: '2026-12-14', endsOn: '2026-12-16', note: '先做主臥', siteRules: '', confirmedAt: '2026-12-10T02:00:00Z', confirmedBy: '阿磚',
  doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: false, items: [] },
  standards: [{ text: '磁磚留縫 2 mm', new: false }, { text: '轉角收邊先問我', new: true }],
}
const done = { ...base, doneAt: '2026-12-16T08:00:00Z', doneBy: '阿磚' }
const show = (crew: ShareCrew) => render(<CrewView token="abc" crew={crew} address="" onUpdated={() => {}} />)
const lines = () => within(screen.getByRole('region', { name: '施工要求' })).getAllByRole('listitem').map((line) => line.textContent)

describe('CrewStandards', () => {
  it('lists the standards openly next to the designer note and marks the ones added after the crew confirmed', () => {
    show(base)
    const section = screen.getByRole('region', { name: '施工要求' })
    expect(section.querySelector('details')).toBeNull()
    expect(lines()).toEqual(['磁磚留縫 2 mm', '新轉角收邊先問我'])
    expect(within(section).getByText('你確認進場後，設計師加了或改了 1 條')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: '注意事項' })).getByText('先做主臥')).toBeInTheDocument()
  })

  it('folds after the crew reported done, and opens again for rework', () => {
    const { unmount } = show(done)
    expect(screen.getByRole('heading', { name: '施工要求' }).closest('details')).not.toHaveAttribute('open')
    expect(screen.getByText('2 條')).toBeInTheDocument()
    unmount()
    show({ ...done, rework: { requestedAt: '2026-12-17T02:00:00Z', note: '補縫', photoIds: [], doneAt: null, doneBy: '', doneNote: '' } })
    expect(screen.getByRole('region', { name: '施工要求' }).querySelector('details')).toBeNull()
  })

  it('shows nothing when there are none', () => {
    show({ ...base, standards: [] })
    expect(screen.queryByText('施工要求')).toBeNull()
  })
})
