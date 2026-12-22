import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ShareCrew } from '../../api/types.ts'
import { crewMaterialStatus } from '../../lib/crewMaterials.ts'
import CrewMaterials from './CrewMaterials.tsx'
import CrewView from './CrewView.tsx'

const crew: ShareCrew = {
  trade: '泥作',
  crewName: '阿土',
  startsOn: '2026-12-23',
  endsOn: '2026-12-26',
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

describe('CrewMaterials', () => {
  it('words arrival, expected and unknown dates', () => {
    expect(crewMaterialStatus({ expectedOn: '2026-12-25', arrivedOn: '2026-12-19' })).toBe('已到貨 12/19（六）')
    expect(crewMaterialStatus({ expectedOn: '2026-12-25', arrivedOn: '' })).toBe('預計 12/25（五）到貨')
    expect(crewMaterialStatus({ expectedOn: '', arrivedOn: '' })).toBe('到貨日未定')
  })

  it('lists items with notes and flags the ones arriving after the crew starts', () => {
    render(
      <CrewMaterials
        materials={[
          { item: '霧面灰地磚', note: '60x60 40 箱', expectedOn: '2026-12-25', arrivedOn: '', lateForCrew: true },
          { item: '填縫劑', note: '', expectedOn: '', arrivedOn: '', lateForCrew: false },
          { item: '防水漆', note: '', expectedOn: '2026-12-20', arrivedOn: '2026-12-19', lateForCrew: false },
        ]}
      />,
    )
    const section = screen.getByRole('region', { name: '材料' })
    expect(within(section).getByText('1 項晚於您進場')).toBeInTheDocument()
    expect(section.querySelector('details')).not.toHaveAttribute('open')
    const tile = within(section).getByText('霧面灰地磚').closest('li') as HTMLElement
    expect(within(tile).getByText('60x60 40 箱')).toBeInTheDocument()
    expect(within(tile).getByText('預計 12/25（五）到貨')).toBeInTheDocument()
    expect(within(tile).getByText('預計到貨晚於您進場日')).toBeInTheDocument()
    expect(within(section).getAllByText('預計到貨晚於您進場日')).toHaveLength(1)
    expect(within(section).getByText('到貨日未定')).toBeInTheDocument()
    expect(within(section).getByText('已到貨 12/19（六）')).toBeInTheDocument()
    expect(within(section).queryByRole('button')).not.toBeInTheDocument()
  })

  it('counts pending items and stays folded when nothing is late', () => {
    render(<CrewMaterials materials={[{ item: '木皮', note: '', expectedOn: '2026-12-22', arrivedOn: '', lateForCrew: false }]} />)
    const section = screen.getByRole('region', { name: '材料' })
    expect(within(section).getByText('1 項未到')).toBeInTheDocument()
    expect(section.querySelector('details')).not.toHaveAttribute('open')
  })

  it('is hidden on the crew link when no material order matches the trade', () => {
    render(<CrewView token="abc" crew={{ ...crew, materials: [] }} address="" onUpdated={() => {}} />)
    expect(screen.queryByRole('region', { name: '材料' })).not.toBeInTheDocument()
  })

  it('shows on the crew link when orders match the trade', () => {
    render(<CrewView token="abc" crew={{ ...crew, materials: [{ item: '地磚', note: '', expectedOn: '', arrivedOn: '', lateForCrew: false }] }} address="" onUpdated={() => {}} />)
    expect(screen.getByRole('region', { name: '材料' })).toBeInTheDocument()
  })
})
