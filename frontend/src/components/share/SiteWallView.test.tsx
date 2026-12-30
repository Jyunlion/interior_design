import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { ShareSiteWall } from '../../api/types.ts'
import { wallDesk } from '../../test/siteWall.ts'
import { onSiteToday } from '../../lib/siteWall.ts'
import SiteWallView from './SiteWallView.tsx'

const { workHours, workCalendar, trades } = wallDesk

function scan(search: string, wall: Partial<ShareSiteWall> = {}) {
  render(
    <MemoryRouter initialEntries={[`/s/tok${search}`]}>
      <SiteWallView wall={{ workHours, workCalendar, trades, ended: false, ...wall }} />
    </MemoryRouter>,
  )
}

const tradeNames = () => screen.getAllByText(/^(水電|木作)$/).map((name) => name.textContent)

describe('SiteWallView', () => {
  it('shows the latest dates and hours with the details closed', () => {
    scan('')
    expect(screen.getByText('週一～週六 09:00–17:00')).toBeInTheDocument()
    expect(tradeNames()).toEqual(['水電', '木作'])
    expect(screen.getByText('開關離地 120 公分').closest('details')).not.toHaveAttribute('open')
  })

  it('puts the scanned trade first and opens it', () => {
    scan('?v=12')
    expect(tradeNames()).toEqual(['木作', '水電'])
  })

  it('marks the trade that is on site today, and nobody on a day off', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2098-12-30T04:00:00Z'))
    scan('')
    expect(screen.getByText('今天').parentElement).toHaveTextContent('水電')
    vi.useRealTimers()
    expect(onSiteToday(trades[0].visits, workCalendar, '2099-01-01')).toBe(false)
  })

  it('opens the details of the scanned trade', () => {
    scan('?v=11')
    expect(screen.getByText('開關離地 120 公分').closest('details')).toHaveAttribute('open')
    expect(screen.getByText(/櫃體還有沒定案的/)).toBeInTheDocument()
  })

  it('says only that the site is finished once it is', () => {
    scan('', { ended: true, trades: [] })
    expect(screen.getByText('這個工地已經完工，沒有要進場的工班了。')).toBeInTheDocument()
    expect(screen.queryByText('進場日期')).not.toBeInTheDocument()
  })
})
