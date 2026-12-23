import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ShareDesignStep } from '../../api/types.ts'
import DesignProgress from './DesignProgress.tsx'

const steps: ShareDesignStep[] = [
  { name: '丈量', dueOn: '2026-12-01', done: true },
  { name: '平面配置', dueOn: '2026-12-10', changedFrom: '2026-12-07', done: false },
  { name: '提案與風格', dueOn: '2026-12-15', done: false },
]

describe('DesignProgress', () => {
  it('shows the current step, the changed date and what comes next', () => {
    render(<DesignProgress steps={steps} today="2026-12-08" />)
    expect(screen.getByText('目前：平面配置')).toBeInTheDocument()
    const items = screen.getAllByRole('listitem')
    expect(items[1]).toHaveAttribute('aria-current', 'step')
    expect(within(items[1]).getByText('預計 12/10（四），原訂 12/7（一）')).toBeInTheDocument()
    expect(within(items[2]).getByText('預計 12/15（二）')).toBeInTheDocument()
  })

  it('says the design is finished when every step is done', () => {
    render(<DesignProgress steps={steps.map((step) => ({ ...step, done: true }))} today="2026-12-08" />)
    expect(screen.getByText('設計都完成了，接著準備開工')).toBeInTheDocument()
  })
})
