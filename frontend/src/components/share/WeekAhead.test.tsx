import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import WeekAhead, { type WeekAheadDay } from './WeekAhead.tsx'

const days: WeekAheadDay[] = [
  { date: '2026-12-21', trades: ['水電'] },
  { date: '2026-12-22', trades: ['水電', '木作'] },
  { date: '2026-12-23', trades: [], offReason: '大樓消防檢查' },
  { date: '2026-12-24', trades: [] },
  { date: '2026-12-25', trades: [], offReason: '行憲紀念日' },
  { date: '2026-12-26', trades: [], offReason: '不施工日' },
  { date: '2026-12-27', trades: [], offReason: '週日' },
]

function rows(): string[] {
  return within(screen.getByRole('list')).getAllByRole('listitem').map((item) => item.textContent ?? '')
}

describe('WeekAhead', () => {
  it('folds to today and lists all seven days inside', () => {
    render(<WeekAhead days={days} upcoming={[]} />)

    const summary = screen.getByRole('heading', { name: '接下來 7 天' }).closest('summary')
    expect(summary).toHaveTextContent('今天 水電')
    expect(rows()).toEqual([
      '今天 12/21（一）水電',
      '明天 12/22（二）水電、木作',
      '12/23（三）不施工（大樓消防檢查）',
      '12/24（四）沒有安排',
      '12/25（五）不施工（行憲紀念日）',
      '12/26（六）不施工',
      '12/27（日）不施工（週日）',
    ])
  })

  it('summarises the next working day when today is free', () => {
    render(<WeekAhead days={[{ date: '2026-12-20', trades: [] }, ...days]} upcoming={[]} />)
    expect(screen.getByRole('heading', { name: '接下來 7 天' }).closest('summary')).toHaveTextContent('12/21（一） 水電')
  })

  it('lists the visits the client has to be there for, but not one that is being moved', () => {
    const appointments = [
      { id: 1, title: '現場會議', startsOn: '2026-12-22', startsAt: '14:00' },
      { id: 2, title: '選磁磚', startsOn: '2026-12-24', startsAt: '' },
      { id: 3, title: '驗收', startsOn: '2026-12-23', startsAt: '', moving: true },
    ]
    const { rerender } = render(<WeekAhead days={days} upcoming={[]} appointments={appointments} />)
    expect(rows().slice(1, 4)).toEqual(['明天 12/22（二）水電、木作14:00 現場會議（需要您到場）', '12/23（三）不施工（大樓消防檢查）', '12/24（四）選磁磚（需要您到場）'])

    rerender(<WeekAhead days={days.map((day) => ({ ...day, trades: [] }))} upcoming={[]} appointments={appointments} />)
    expect(screen.getByRole('heading', { name: '接下來 7 天' }).closest('summary')).toHaveTextContent('12/22（二） 14:00 現場會議')
  })

  it('says which of the coming days are noisy, across days off, and only when there are any', () => {
    const { rerender } = render(<WeekAhead days={days.map((day, index) => ({ ...day, noisy: [0, 1].includes(index) }))} upcoming={[]} />)
    expect(screen.getByText('這幾天比較吵：').closest('p')).toHaveTextContent('這幾天比較吵：12/21（一）～12/22（二），會有敲打或切割的聲音。')
    expect(rows().slice(0, 3)).toEqual(['今天 12/21（一）水電比較吵', '明天 12/22（二）水電、木作比較吵', '12/23（三）不施工（大樓消防檢查）'])

    const weekend: WeekAheadDay[] = [{ date: '2026-12-26', trades: ['拆除'], noisy: true }, days[6], { date: '2026-12-28', trades: ['拆除'], noisy: true }, { date: '2026-12-29', trades: [] }, { date: '2026-12-30', trades: ['水電'], noisy: true }]
    rerender(<WeekAhead days={weekend} upcoming={[]} />)
    expect(screen.getByText('這幾天比較吵：').closest('p')).toHaveTextContent('12/26（六）～12/28（一）、12/30（三）')

    rerender(<WeekAhead days={days} upcoming={[]} />)
    expect(screen.queryByText('這幾天比較吵：')).toBeNull()
  })

  it('lists crews arriving after the week and hides when nothing is coming', () => {
    const upcoming = [
      { trade: '水電', startsOn: '2026-12-21', endsOn: '2026-12-22' },
      { trade: '油漆', startsOn: '2026-12-29', endsOn: '2026-12-30' },
    ]
    const { container, rerender } = render(<WeekAhead days={days} upcoming={upcoming} />)

    expect(screen.getByText('之後進場：油漆 12/29（二）～12/30（三）')).toBeInTheDocument()

    rerender(<WeekAhead days={[]} upcoming={upcoming} />)
    expect(container).toBeEmptyDOMElement()
  })
})
