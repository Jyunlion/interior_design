import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CrewWorkItem } from '../../api/types.ts'
import CrewWork from './CrewWork.tsx'

function workItem(fields: Partial<CrewWorkItem>): CrewWorkItem {
  return { key: '', name: '', brandModel: '', unit: '式', quantityMilli: 1000, note: '', changeOrderNumber: 0, changeOrderTitle: '', ...fields }
}

describe('CrewWork', () => {
  it('lists quote items then change order items without money', () => {
    const items = [
      workItem({ name: '客廳電視櫃', brandModel: '得利 F-101', unit: '尺', quantityMilli: 8500, note: '白色烤漆' }),
      workItem({ name: '書房層板', unit: '片', quantityMilli: 3000, changeOrderNumber: 1, changeOrderTitle: '加做層板' }),
      workItem({ name: '踢腳板', unit: '尺', quantityMilli: -20000, changeOrderNumber: 2, changeOrderTitle: '取消踢腳板' }),
    ]
    render(<CrewWork trade="木作" work={{ hasConfirmedQuote: true, items }} />)

    const section = screen.getByRole('region', { name: '施工項目' })
    const quote = within(section).getByRole('region', { name: '報價項目' })
    expect(within(quote).getByRole('listitem').textContent).toBe('客廳電視櫃8.5 尺規格：得利 F-101白色烤漆')
    expect(within(section).getByRole('region', { name: '變更單 #1 加做層板' })).toHaveTextContent('書房層板3 片')
    const deduction = within(section).getByRole('region', { name: '變更單 #2 取消踢腳板' })
    expect(within(deduction).getByText('減項')).toBeInTheDocument()
    expect(within(deduction).getByText('20 尺')).toBeInTheDocument()
    expect(section).not.toHaveTextContent(/NT\$|\$/)
  })

  it('hints when the confirmed quote has nothing for this trade', () => {
    render(<CrewWork trade="油漆" work={{ hasConfirmedQuote: true, items: [] }} />)
    expect(screen.getByRole('region', { name: '施工項目' })).toHaveTextContent('報價裡沒有「油漆」的項目')
  })

  it('stays hidden before the client confirms a quote', () => {
    const { container } = render(<CrewWork trade="木作" work={{ hasConfirmedQuote: false, items: [] }} />)
    expect(container).toBeEmptyDOMElement()
  })
})
