import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ClientTodo } from '../../api/types.ts'
import ClientTodos from './ClientTodos.tsx'

describe('ClientTodos', () => {
  it('renders nothing when the client has nothing to do', () => {
    const { container } = render(<ClientTodos todos={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('links each open action to its own share link with amount and deadline', () => {
    const todos: ClientTodo[] = [
      { kind: 'quote', title: '報價單 第 2 版', amount: 500000, dueOn: '2026-12-31', overdue: false, token: 'q1' },
      { kind: 'change_order', title: '#3 追加插座', amount: 3000, dueOn: '2026-12-04', overdue: true, token: 'c3' },
      { kind: 'payment', title: '第 1 期', amount: 300000, dueOn: '2026-12-08', overdue: false, token: 'p1' },
      { kind: 'selections', title: '選材確認', count: 2, overdue: false, token: 's1' },
      { kind: 'meeting', title: '2026-12-01 廚房討論', overdue: false },
    ]
    render(<ClientTodos todos={todos} />)

    const section = screen.getByRole('region', { name: /待您處理/ })
    expect(within(section).getByText('5')).toBeInTheDocument()
    const links = within(section).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/s/q1', '/s/c3', '/s/p1', '/s/s1'])
    expect(links[0]).toHaveTextContent('確認報價')
    expect(links[0]).toHaveTextContent('NT$ 500,000')
    expect(links[0]).toHaveTextContent('報價有效至 12/31（四）')
    expect(links[1]).toHaveTextContent('回覆期限 12/4（五）・已逾期')
    expect(links[2]).toHaveTextContent('付款期限 12/8（二）')
    expect(links[2]).not.toHaveTextContent('已逾期')
    expect(links[3]).toHaveTextContent('2 項待選')
    expect(within(section).getByText('確認會議紀錄').closest('a')).toBeNull()
    expect(within(section).getByText('請向設計師索取連結')).toBeInTheDocument()
  })
  it('tells the client a transfer report was not confirmed', () => {
    const dismissedReport = { amount: 30000, transferredOn: '2026-12-09', reportedAt: '2026-12-09T02:00:00Z', reason: '金額不符', dismissedAt: '2026-12-11T02:00:00Z' }
    render(<ClientTodos todos={[{ kind: 'payment', title: '第 1 期', amount: 300000, dueOn: '2026-12-18', overdue: false, token: 'p1', dismissedReport }]} />)
    expect(screen.getByRole('link')).toHaveTextContent('設計師尚未確認您 12/9 回報的 NT$ 30,000：金額不符，可打開重新回報')
  })

  it('shows a reported transfer as waiting for the designer instead of a deadline', () => {
    render(<ClientTodos todos={[{ kind: 'payment', title: '第 1 期', amount: 300000, dueOn: '2026-12-08', overdue: false, token: 'p1', transferReported: true, reportedAmount: 300000 }]} />)
    const link = screen.getByRole('link')
    expect(link).toHaveTextContent('已回報匯款 NT$ 300,000，等待設計師確認')
    expect(link).not.toHaveTextContent('付款期限')
  })
  it('keeps the deadline and the remaining amount after a partial transfer report', () => {
    render(<ClientTodos todos={[{ kind: 'payment', title: '第 1 期', amount: 98700, dueOn: '2026-12-08', overdue: true, token: 'p1', transferReported: true, reportedAmount: 50000 }]} />)
    const link = screen.getByRole('link')
    expect(link).toHaveTextContent('已回報匯款 NT$ 50,000，等待設計師確認')
    expect(link).toHaveTextContent('尚差 NT$ 48,700・付款期限 12/8（二）・已逾期')
    expect(link.querySelector('.group__aside')).toHaveTextContent('NT$ 48,700')
  })
  it('writes a reducing change order as 減少 instead of a negative amount', () => {
    render(<ClientTodos todos={[{ kind: 'change_order', title: '#1 客房改不鋪地板', amount: -14000, overdue: false, token: 'c1' }]} />)
    const aside = screen.getByRole('link').querySelector('.group__aside')
    expect(aside).toHaveTextContent('減少 NT$ 14,000')
    expect(aside).not.toHaveTextContent('-NT$')
  })
  it('links an issued settlement to its confirmation page', () => {
    render(<ClientTodos todos={[{ kind: 'settlement', title: '結算單 第 1 版', amount: 40000, overdue: false, token: 'st1' }]} />)
    const link = screen.getByRole('link')
    expect(link).toHaveAttribute('href', '/s/st1')
    expect(link).toHaveTextContent('確認結算單')
    expect(link).toHaveTextContent('結算單 第 1 版')
    expect(link).toHaveTextContent('NT$ 40,000')
  })
})
