import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import StageCard from './StageCard.tsx'

describe('StageCard', () => {
  it.each([
    [{ phase: 'not_started' }, '0%'],
    [{ phase: 'working' }, '0%'],
    [{ phase: 'working', percent: 35 }, '35%'],
    [{ phase: 'finished' }, '100%'],
    [{ phase: 'unscheduled' }, undefined],
  ] as const)('fills the tape as far as the work has come: %o', (stage, width) => {
    const { container } = render(<StageCard stage={{ current: [], next: [], ...stage }} />)
    expect(container.querySelector<HTMLElement>('.tape__fill')?.style.width).toBe(width)
  })

  it('shows the current trade, the next trade and the completion bar', () => {
    render(
      <StageCard
        stage={{
          phase: 'working',
          current: [{ trade: '水電', startsOn: '2026-12-16', endsOn: '2026-12-18' }],
          next: [{ trade: '泥作', startsOn: '2026-12-19', endsOn: '2026-12-22' }],
          percent: 35,
        }}
      />,
    )
    expect(screen.getByRole('region', { name: '工程階段' })).toHaveTextContent('目前：水電進行中（12/16–12/18）下一步：泥作 12/19 進場約完成 35%')
    expect(screen.getByRole('progressbar', { name: '完成比例' })).toHaveAttribute('aria-valuenow', '35')
  })

  it('shows only the headline once construction is finished', () => {
    render(<StageCard stage={{ phase: 'finished', current: [], next: [] }} />)
    expect(screen.getByRole('region', { name: '工程階段' })).toHaveTextContent(/^已完工，等待驗收$/)
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('shows no percentage without one and says which trade waits for the designer', () => {
    render(<StageCard stage={{ phase: 'working', current: [], next: [], checking: ['拆除', '水電'] }} />)
    expect(screen.getByRole('region', { name: '工程階段' })).toHaveTextContent('目前：今天沒有工班進場拆除、水電已回報完工，設計師確認後才算完成')
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })
})
