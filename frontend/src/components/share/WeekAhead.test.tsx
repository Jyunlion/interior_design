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
