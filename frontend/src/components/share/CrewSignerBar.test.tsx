import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { ShareCrew } from '../../api/types.ts'
import CrewSignerBar from './CrewSignerBar.tsx'
import CrewSignerProvider from './CrewSignerProvider.tsx'

const crew: ShareCrew = {
  trade: '泥作',
  crewName: '',
  startsOn: '2026-12-19',
  endsOn: '2026-12-25',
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

function renderBar(value: ShareCrew) {
  return render(
    <CrewSignerProvider token="abc" crew={value}>
      <CrewSignerBar />
    </CrewSignerProvider>,
  )
}

describe('CrewSignerBar', () => {
  afterEach(() => {
    localStorage.clear()
  })

  it('shows the known name once with a way to change it', () => {
    renderBar({ ...crew, crewName: '阿財' })
    expect(screen.getByRole('group', { name: '署名' })).toHaveTextContent('署名：阿財不是我，改名')
    fireEvent.click(screen.getByRole('button', { name: '不是我，改名' }))
    expect(screen.getByLabelText(/您的姓名/)).toHaveValue('阿財')
  })

  it('asks a first-time visitor for a name and keeps it for this link', () => {
    renderBar(crew)
    expect(screen.getByRole('button', { name: '好' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/您的姓名/), { target: { value: ' 阿財 ' } })
    fireEvent.click(screen.getByRole('button', { name: '好' }))
    expect(screen.getByRole('group', { name: '署名' })).toHaveTextContent('署名：阿財')
    expect(localStorage.getItem('crewSignerName:abc')).toBe('阿財')
  })
})
