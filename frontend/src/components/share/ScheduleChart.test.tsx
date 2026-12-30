import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ScheduleChart from './ScheduleChart.tsx'

const items = [
  { trade: '水電', startsOn: '2027-01-02', endsOn: '2027-01-05' },
  { trade: '清潔', startsOn: '2027-03-20', endsOn: '2027-03-20' },
]

describe('ScheduleChart', () => {
  it('writes the days of each trade and tells the last crew day from the finish date', () => {
    const { rerender } = render(<ScheduleChart items={items} today="2027-01-03" finishOn="2027-03-25" />)
    expect(screen.getByText('1/2～1/5')).toBeInTheDocument()
    expect(screen.getByText('工班做到 3/20（六），預計完工是 3/25（四）')).toBeInTheDocument()
    rerender(<ScheduleChart items={items} today="2027-01-03" finishOn="2027-03-15" />)
    expect(screen.getByText('工班排到 3/20（六），比預計完工 3/15（一） 晚')).toBeInTheDocument()
    rerender(<ScheduleChart items={items} today="2027-01-03" />)
    expect(screen.queryByText(/預計完工/)).not.toBeInTheDocument()
  })

  it('puts the icon of each trade before its name', () => {
    render(<ScheduleChart items={[...items, { trade: '庭園', startsOn: '2027-03-21', endsOn: '2027-03-21' }]} today="2027-01-03" />)
    const icons = screen.getAllByRole('listitem').map((row) => [row.querySelector('.trade-icon')?.getAttribute('data-shape'), row.querySelector('.gantt__trade')?.textContent])
    expect(icons).toEqual([['utilities', '水電'], ['cleaning', '清潔'], ['other', '庭園']])
  })
})
