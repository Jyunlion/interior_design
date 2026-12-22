import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ClientTodo, ShareDesignStep } from '../../api/types.ts'
import DesignProgress from './DesignProgress.tsx'

const steps: ShareDesignStep[] = [
  { name: '丈量', dueOn: '2026-12-01', done: true },
  { name: '平面配置', dueOn: '2026-12-10', changedFrom: '2026-12-07', done: false },
  { name: '提案與風格', dueOn: '2026-12-15', done: false },
]

const proposalTodo = { kind: 'proposal', title: '客廳風格', token: 'prop-1' } as ClientTodo

describe('DesignProgress', () => {
  it('shows the current step, the changed date and what comes next', () => {
    render(<DesignProgress token="prog-1" changes={[]} onUpdated={() => undefined} steps={steps} todos={[]} today="2026-12-08" />)
    expect(screen.getByText('目前：平面配置')).toBeInTheDocument()
    const items = screen.getAllByRole('listitem')
    expect(items[1]).toHaveAttribute('aria-current', 'step')
    expect(within(items[1]).getByText('預計 12/10（四），原訂 12/7（一）')).toBeInTheDocument()
    expect(within(items[2]).getByText('預計 12/15（二）')).toBeInTheDocument()
    expect(screen.getByText('目前沒有需要您處理的事。')).toBeInTheDocument()
  })

  it('links straight to the one thing the client must answer', () => {
    render(<DesignProgress token="prog-1" changes={[]} onUpdated={() => undefined} steps={steps} todos={[proposalTodo]} today="2026-12-08" />)
    expect(screen.getByRole('link', { name: '需要您：看設計提案、選方案' })).toHaveAttribute('href', '/s/prop-1')
  })

  it('leads to the list when several things wait', () => {
    render(<DesignProgress token="prog-1" changes={[]} onUpdated={() => undefined} steps={steps} todos={[proposalTodo, { kind: 'task', title: '選插座位置' } as ClientTodo]} today="2026-12-08" />)
    expect(screen.getByRole('link', { name: '需要您：看設計提案、選方案，另有 1 件' })).toHaveAttribute('href', '#client-todos-title')
  })

  it('says the design is finished when every step is done', () => {
    render(<DesignProgress token="prog-1" changes={[]} onUpdated={() => undefined} steps={steps.map((step) => ({ ...step, done: true }))} todos={[]} today="2026-12-08" />)
    expect(screen.getByText('設計都完成了，接著準備開工')).toBeInTheDocument()
  })
})
