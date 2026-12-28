import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import QuoteBudget from './QuoteBudget.tsx'

const items = [
  { trade: '木作', amount: 600_000 },
  { trade: '泥作', amount: 300_000 },
  { trade: '水電', amount: 200_000 },
  { trade: '油漆', amount: 100_000 },
]

function region() {
  return screen.getByRole('region', { name: /業主預算比較/ })
}

describe('QuoteBudget', () => {
  it('renders nothing without a budget', () => {
    const { container } = render(<QuoteBudget budget={0} total={500_000} quoteLabel="目前報價" items={items} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows a within-budget line without the trade list', () => {
    render(<QuoteBudget budget={1_300_000} total={1_200_000} quoteLabel="目前報價（含稅）" items={items} />)
    expect(region()).toHaveAttribute('data-state', 'within')
    expect(region()).toHaveTextContent('業主預算 NT$ 1,300,000')
    expect(region()).toHaveTextContent('目前報價（含稅） NT$ 1,200,000')
    expect(region()).toHaveTextContent('還剩 NT$ 100,000')
    expect(screen.queryByText(/金額最大的/)).not.toBeInTheDocument()
  })

  it('marks up to 10% over as a warning and lists the largest trades', () => {
    render(<QuoteBudget budget={1_100_000} total={1_200_000} quoteLabel="目前報價" items={items} />)
    expect(region()).toHaveAttribute('data-state', 'slightlyOver')
    expect(region()).toHaveTextContent('超出 NT$ 100,000（9.1%）')
    fireEvent.click(screen.getByText('金額最大的 3 個工種'))
    const rows = screen.getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('木作NT$ 600,000（佔 50%）')
    expect(rows[2]).toHaveTextContent('水電NT$ 200,000（佔 17%）')
  })

  it('opens the trial at the trade that was tapped', () => {
    render(
      <MemoryRouter>
        <QuoteBudget budget={1_100_000} total={1_200_000} quoteLabel="目前報價" items={items} trialPath={(trade) => `/quotes/4/trial?trade=${trade}`} />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByText('金額最大的 3 個工種'))
    expect(screen.getByRole('link', { name: /木作/ })).toHaveAttribute('href', '/quotes/4/trial?trade=木作')
  })

  it('marks more than 10% over as over budget', () => {
    render(<QuoteBudget budget={1_000_000} total={1_200_000} quoteLabel="目前報價" items={items} />)
    expect(region()).toHaveAttribute('data-state', 'over')
    expect(region()).toHaveTextContent('超出 NT$ 200,000（20%）')
    expect(screen.getByText('金額最大的 3 個工種')).toBeInTheDocument()
  })

  it('leaves out the trade list when no items are given', () => {
    render(<QuoteBudget budget={1_000_000} total={1_200_000} quoteLabel="第 2 版報價" />)
    expect(screen.queryByText(/金額最大的/)).not.toBeInTheDocument()
  })

  it('hides the trade expander when no trade has an amount', () => {
    render(
      <QuoteBudget
        budget={1_000_000}
        total={1_200_000}
        quoteLabel="目前報價"
        items={[
          { trade: '木作', amount: 0 },
          { trade: '泥作', amount: Number.NaN },
          { trade: '', amount: -50_000 },
        ]}
      />,
    )
    expect(region()).toHaveAttribute('data-state', 'over')
    expect(screen.queryByText(/金額最大的/)).not.toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('hides the trade expander for an empty item list', () => {
    render(<QuoteBudget budget={1_000_000} total={1_200_000} quoteLabel="目前報價" items={[]} />)
    expect(screen.queryByText(/金額最大的/)).not.toBeInTheDocument()
  })

  it('shows the budget, quote and gap without literal slash separators', () => {
    render(<QuoteBudget budget={1_100_000} total={1_200_000} quoteLabel="目前報價" items={items} />)
    expect(region()).not.toHaveTextContent('／')
    expect(region()).toHaveTextContent('業主預算')
    expect(region()).toHaveTextContent('目前報價')
    expect(region()).toHaveTextContent('超出')
  })

  it('gives no verdict while nothing is priced yet', () => {
    render(<QuoteBudget budget={1_500_000} total={0} quoteLabel="目前報價" items={[]} />)
    expect(region()).toHaveAttribute('data-state', 'unpriced')
    expect(region()).toHaveTextContent('業主預算 NT$ 1,500,000目前報價 NT$ 0')
    expect(region()).not.toHaveTextContent(/還剩|超出|在預算內/)
  })
})
