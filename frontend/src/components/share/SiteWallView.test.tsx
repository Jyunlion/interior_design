import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { ShareSiteWall } from '../../api/types.ts'
import { wallDesk } from '../../test/siteWall.ts'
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
