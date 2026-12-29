import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import TakeOverLine from './TakeOverLine.tsx'

const taken = { afterTrade: '木作', lines: ['板縫', '釘頭'], by: '阿彩', at: '2026-12-15T00:10:00Z', fine: true }

it('says who took over on which day and what they looked at', () => {
  render(<TakeOverLine taken={taken} />)
  expect(screen.getByText(/12\/15 08:10 接手木作/)).toHaveTextContent('都沒問題')
  expect(screen.getByText('阿彩看過：')).toBeInTheDocument()
  expect(screen.getAllByRole('listitem').map((line) => line.textContent)).toEqual(['板縫', '釘頭'])
  expect(screen.queryByRole('link')).toBeNull()
})

it('keeps the way to a problem that was fixed without marking it as open', () => {
  render(<TakeOverLine taken={{ ...taken, fine: false, issueId: 4, outcome: 'fixed', fixTrade: '木作' }} />)
  expect(screen.getByText('回報的地方木作改好了')).not.toHaveClass('text-warning')
  expect(screen.getByRole('link')).toBeInTheDocument()
})

it('leads to the reported problem', () => {
  render(<TakeOverLine taken={{ ...taken, fine: false, issueId: 4 }} />)
  expect(screen.getByText('回報有問題')).toBeInTheDocument()
  expect(screen.getByRole('link')).toHaveAttribute('href', '#crew-issues')
})
