import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import InstallmentSum from './InstallmentSum.tsx'

const change = (id: number, changeOrderTitle: string, amount: number) => ({ changeOrderId: id, changeOrderNumber: id, changeOrderTitle, amount })

describe('how an installment amount adds up', () => {
  it('starts from the agreed amount and lists every change order with its sign', () => {
    render(<InstallmentSum amount={407000} share="40%" adjustments={[change(1, '加做書櫃', 12000), change(2, '取消天花板', -5000)]} />)
    const lines = screen.getAllByRole('listitem').map((item) => item.textContent)
    expect(lines).toEqual(['原本 40% NT$ 400,000', '變更單 #1 加做書櫃 +NT$ 12,000', '變更單 #2 取消天花板 -NT$ 5,000'])
  })

  it('leaves the agreed line out for an installment made only of a change order', () => {
    render(<InstallmentSum amount={12000} share="" adjustments={[change(1, '加做書櫃', 12000)]} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
  })

  it('shows nothing without adjustments', () => {
    const { container } = render(<InstallmentSum amount={12000} share="30%" adjustments={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
