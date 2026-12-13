import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { todayInTaipei } from '../../lib/format.ts'
import { addDays } from '../../lib/schedule.ts'
import OnsiteAppointments from './OnsiteAppointments.tsx'

describe('OnsiteAppointments', () => {
  it('lists today and later only, with the place defaulting to the site', () => {
    const today = todayInTaipei()
    render(
      <OnsiteAppointments
        appointments={[
          { startsOn: addDays(today, -1), startsAt: '', title: '已過的丈量', place: '', note: '' },
          { startsOn: today, startsAt: '10:00', title: '水電確認', place: '', note: '請留人開門' },
          { startsOn: addDays(today, 5), startsAt: '', title: '選材', place: '冠軍建材', note: '' },
        ]}
      />,
    )
    const section = screen.getByRole('region', { name: '需要您到場' })
    expect(within(section).queryByText('已過的丈量')).toBeNull()
    expect(within(section).getByText('今天')).toBeTruthy()
    expect(within(section).getByText('地點：案場')).toBeTruthy()
    expect(within(section).getByText('地點：冠軍建材')).toBeTruthy()
    expect(within(section).getByText('請留人開門')).toBeTruthy()
  })

  it('renders nothing without upcoming appointments', () => {
    const { container } = render(<OnsiteAppointments appointments={[]} />)
    expect(container.innerHTML).toBe('')
  })
})
