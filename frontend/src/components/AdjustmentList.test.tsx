import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import AdjustmentList from './AdjustmentList.tsx'

describe('AdjustmentList', () => {
  it('lists change orders folded into a milestone with signed amounts', () => {
    render(
      <AdjustmentList
        adjustments={[
          { changeOrderId: 1, changeOrderNumber: 1, changeOrderTitle: '加做書櫃', amount: 12000 },
          { changeOrderId: 2, changeOrderNumber: 2, changeOrderTitle: '取消天花板', amount: -5000 },
        ]}
      />,
    )
    const items = screen.getAllByRole('listitem').map((item) => item.textContent)
    expect(items).toEqual(['含變更單 #1 加做書櫃 +NT$ 12,000', '含變更單 #2 取消天花板 -NT$ 5,000'])
  })

  it('renders nothing without adjustments', () => {
    const { container } = render(<AdjustmentList adjustments={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
