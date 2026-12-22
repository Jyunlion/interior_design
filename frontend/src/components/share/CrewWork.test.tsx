import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CrewWorkItem } from '../../api/types.ts'
import CrewWork from './CrewWork.tsx'

function workItem(fields: Partial<CrewWorkItem>): CrewWorkItem {
  return { key: '', name: '', brandModel: '', unit: '式', quantityMilli: 1000, note: '', changeOrderNumber: 0, changeOrderTitle: '', changeOrderReason: '', approvedOn: '', ...fields }
}

describe('CrewWork', () => {
  it('shows change orders first as the source of truth, then the original quote, without money', () => {
    const items = [
      workItem({ key: 'quote:1:0', name: '浴室給排水管更新', brandModel: '南亞 PVC', unit: '式', quantityMilli: 1000, note: '含排水' }),
      workItem({ key: 'change_order:5:0', name: '全室給水管更換不鏽鋼管', unit: '式', changeOrderNumber: 1, changeOrderTitle: '改不鏽鋼管', changeOrderReason: '業主擔心 PVC 老化', approvedOn: '2026-12-08' }),
      workItem({ key: 'change_order:6:0', name: '陽台插座', unit: '組', quantityMilli: -2000, changeOrderNumber: 2, changeOrderTitle: '取消陽台插座', approvedOn: '2026-12-09' }),
    ]
    render(<CrewWork trade="水電" work={{ hasConfirmedQuote: true, items }} />)

    const section = screen.getByRole('region', { name: '施工項目' })
    expect(within(section).getByText('報價項目與變更單不同時，以變更單為準；有疑問請 LINE 問設計師')).toBeInTheDocument()
    const changes = within(section).getByRole('region', { name: '變更單（以此為準）' })
    const groups = within(section).getAllByRole('region').map((region) => region.getAttribute('aria-label') ?? region.getAttribute('aria-labelledby'))
    expect(groups).toEqual(['crew-work-changes-title', '變更單 #2 取消陽台插座', '變更單 #1 改不鏽鋼管', '原報價項目'])
    const first = within(changes).getByRole('region', { name: '變更單 #1 改不鏽鋼管' })
    expect(first).toHaveTextContent('12/8（二） 業主同意')
    expect(first).toHaveTextContent('業主擔心 PVC 老化')
    expect(within(first).getByRole('listitem').textContent).toBe('全室給水管更換不鏽鋼管1 式')
    const deduction = within(changes).getByRole('region', { name: '變更單 #2 取消陽台插座' })
    expect(within(deduction).getByText('減項')).toBeInTheDocument()
    expect(within(deduction).getByText('2 組')).toBeInTheDocument()
    const quote = within(section).getByRole('region', { name: '原報價項目' })
    expect(within(quote).getByRole('listitem').textContent).toBe('浴室給排水管更新1 式規格：南亞 PVC含排水')
    expect(section).not.toHaveTextContent(/NT\$|\$/)
  })

  it('shows the room beside the item', () => {
    render(<CrewWork trade="油漆" work={{ hasConfirmedQuote: true, items: [workItem({ key: 'quote:1:0', name: '乳膠漆', space: '主臥' }), workItem({ key: 'quote:1:1', name: '補批土' })] }} />)
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual(['主臥乳膠漆1 式', '補批土1 式'])
  })

  it('marks quote items a change order fully deducts as not needed', () => {
    const items = [
      workItem({ key: 'quote:1:0', name: '陽台洗衣機排水', unit: '處' }),
      workItem({ key: 'quote:1:1', name: '廚房冷熱水出口', unit: '處', quantityMilli: 4000 }),
      workItem({ key: 'change_order:6:0', name: '陽台洗衣機排水', unit: '處', quantityMilli: -1000, changeOrderNumber: 2, changeOrderTitle: '主浴加淨水' }),
    ]
    render(<CrewWork trade="水電" work={{ hasConfirmedQuote: true, items }} />)
    const section = screen.getByRole('region', { name: '施工項目' })
    expect(section).toHaveTextContent('1 項要做')
    const quote = within(section).getByRole('region', { name: '原報價項目' })
    const [drain, kitchen] = within(quote).getAllByRole('listitem')
    expect(drain).toHaveTextContent('不用做（變更單 #2）')
    expect(kitchen).not.toHaveTextContent('不用做')
  })

  it('skips the conflict hint when only the quote has items', () => {
    render(<CrewWork trade="木作" work={{ hasConfirmedQuote: true, items: [workItem({ key: 'quote:1:0', name: '客廳電視櫃' })] }} />)
    const section = screen.getByRole('region', { name: '施工項目' })
    expect(within(section).getByRole('region', { name: '原報價項目' })).toHaveTextContent('客廳電視櫃')
    expect(within(section).queryByRole('region', { name: '變更單（以此為準）' })).toBeNull()
    expect(section).not.toHaveTextContent('以變更單為準')
  })

  it('hints when the confirmed quote has nothing for this trade', () => {
    render(<CrewWork trade="油漆" work={{ hasConfirmedQuote: true, items: [] }} />)
    expect(screen.getByRole('region', { name: '施工項目' })).toHaveTextContent('報價裡沒有「油漆」的項目')
  })

  it('stays hidden before the client confirms a quote', () => {
    const { container } = render(<CrewWork trade="木作" work={{ hasConfirmedQuote: false, items: [] }} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('marks done and unfinished items after the crew reports completion', () => {
    const items = [
      workItem({ key: 'quote:1:0', name: '浴室給排水管更新' }),
      workItem({ key: 'quote:1:1', name: '廚房冷熱水出口', unit: '處', quantityMilli: 4000 }),
      workItem({ key: 'quote:1:2', name: '陽台插座', unit: '組' }),
    ]
    render(<CrewWork trade="水電" work={{ hasConfirmedQuote: true, items }} done={{ unfinishedKeys: ['quote:1:2'] }} />)
    const section = screen.getByRole('region', { name: '施工項目' })
    expect(section).toHaveTextContent('2 項完成・1 項還沒完成')
    expect(section).not.toHaveTextContent('項要做')
    const [pipes, kitchen, socket] = within(section).getAllByRole('listitem')
    expect(within(pipes).getByLabelText('已完成')).toBeInTheDocument()
    expect(within(kitchen).getByLabelText('已完成')).toBeInTheDocument()
    expect(within(socket).queryByLabelText('已完成')).toBeNull()
    expect(within(socket).getByText('還沒完成')).toBeInTheDocument()
  })

  it('says everything is done when no item was left unfinished', () => {
    render(<CrewWork trade="木作" work={{ hasConfirmedQuote: true, items: [workItem({ key: 'quote:1:0', name: '客廳電視櫃' })] }} done={{ unfinishedKeys: [] }} />)
    expect(screen.getByRole('region', { name: '施工項目' })).toHaveTextContent('1 項都完成')
  })
})
