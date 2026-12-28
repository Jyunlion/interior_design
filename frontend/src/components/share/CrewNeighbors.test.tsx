import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CrewNeighbor, ShareCrew } from '../../api/types.ts'
import { neighborState } from '../../lib/crewNeighbors.ts'
import CrewNeighbors from './CrewNeighbors.tsx'

const crew: ShareCrew = {
  trade: '木作',
  crewName: '李小華',
  startsOn: '2026-12-14',
  endsOn: '2026-12-18',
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
  neighbors: [
    { trade: '拆除', startsOn: '2026-12-01', endsOn: '2026-12-03', status: 'done', previous: false },
    { trade: '水電', startsOn: '2026-12-10', endsOn: '2026-12-12', status: 'done', previous: true },
    { trade: '油漆', startsOn: '2026-12-21', endsOn: '2026-12-23', status: 'confirmed', previous: false },
  ],
  work: { hasConfirmedQuote: false, items: [] },
}

function neighbor(status: CrewNeighbor['status']): CrewNeighbor {
  return { trade: '水電', startsOn: '2026-12-10', endsOn: '2026-12-12', status, previous: false }
}

describe('CrewNeighbors', () => {
  it('lists the case trades around this one and highlights the previous trade', () => {
    render(<CrewNeighbors crew={crew} today="2026-12-13" />)
    const section = screen.getByRole('region', { name: '本案工程進度' })
    expect(within(section).getByText('前一個水電已完工')).toBeInTheDocument()
    const items = within(section).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      '拆除12/1（二）～12/3（四）已完工',
      '水電12/10（四）～12/12（六）已完工',
      '木作12/14（一）～12/18（五）你的工程未確認',
      '油漆12/21（一）～12/23（三）已確認進場',
    ])
    expect(items[2]).toHaveAttribute('aria-current', 'true')
    expect([...items[2].querySelectorAll('.no-break')].map((day) => day.textContent)).toEqual(['12/14（一）', '12/18（五）'])
    expect(within(items[2]).getByText('未確認')).toHaveClass('badge--warning')
  })

  it('shows the confirm and done status of the crew own row', () => {
    const { rerender } = render(<CrewNeighbors crew={{ ...crew, confirmedAt: '2026-12-10T02:00:00Z' }} today="2026-12-11" />)
    const own = () => screen.getByRole('listitem', { current: true })
    expect(own().textContent).toBe('木作12/14（一）～12/18（五）你的工程已確認進場')
    rerender(<CrewNeighbors crew={{ ...crew, confirmedAt: '2026-12-10T02:00:00Z', doneAt: '2026-12-18T09:00:00Z' }} today="2026-12-19" />)
    expect(own().textContent).toBe('木作12/14（一）～12/18（五）你的工程已完工')
  })

  it('warns when the previous trade is not finished yet', () => {
    const unfinished = { ...crew, neighbors: [{ ...crew.neighbors[1], status: 'confirmed' as const }] }
    render(<CrewNeighbors crew={unfinished} today="2026-12-11" />)
    expect(document.querySelector('.crew-neighbors__previous')).toHaveTextContent('前一個工種：水電 12/10（四）～12/12（六） 進行中')
    expect(document.querySelector('.crew-neighbors__previous')).toHaveClass('notice--warning')
  })

  it('does not call a trade in rework done', () => {
    const rework = { requestedAt: '2026-12-13T02:00:00Z', note: '補矽利康', photoIds: [], doneAt: null, doneBy: '', doneNote: '' }
    const redoing = { ...crew, neighbors: [{ ...crew.neighbors[1], status: 'rework' as const }] }
    const { rerender } = render(<CrewNeighbors crew={redoing} today="2026-12-12" />)
    expect(document.querySelector('.crew-neighbors__previous')).toHaveTextContent('前一個工種：水電 12/10（四）～12/12（六） 補做中，還沒完工')
    expect(screen.queryByText(/已完工/)).toBeNull()
    rerender(<CrewNeighbors crew={{ ...redoing, doneAt: '2026-12-18T09:00:00Z', rework }} today="2026-12-19" />)
    expect(screen.getByRole('listitem', { current: true })).toHaveTextContent('補做中，還沒完工')
  })

  it('leaves the warning to the hold block from the day before entry', () => {
    const redoing = { ...crew, neighbors: [{ ...crew.neighbors[1], status: 'rework' as const }] }
    render(<CrewNeighbors crew={redoing} today="2026-12-13" />)
    expect(screen.queryByText(/^前一個工種：/)).toBeNull()
  })

  it('renders nothing without other trades', () => {
    const { container } = render(<CrewNeighbors crew={{ ...crew, neighbors: [] }} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('derives the status from the report and today', () => {
    expect(neighborState(neighbor('done'), '2026-12-20').text).toBe('已完工')
    expect(neighborState(neighbor('confirmed'), '2026-12-20').text).toBe('未回報完工')
    expect(neighborState(neighbor('pending'), '2026-12-10').text).toBe('進行中')
    expect(neighborState(neighbor('confirmed'), '2026-12-01').text).toBe('已確認進場')
    expect(neighborState(neighbor('pending'), '2026-12-01').text).toBe('未確認')
  })
})
