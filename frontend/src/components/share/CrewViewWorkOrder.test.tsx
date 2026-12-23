import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CrewWorkItem, ShareCrew, ShareView, ShareWorkOrder } from '../../api/types.ts'
import CrewView from './CrewView.tsx'

const order: ShareWorkOrder = {
  id: 5, extra: false, version: 1, total: 150000, objection: '', objectedBy: '', objectedAt: null, confirmedAt: null, confirmedBy: '',
  mode: 'lump', lines: [{ name: '配管配線', space: '', unit: '式', quantityMilli: 1000, unitPrice: 0 }], withMaterials: true, startsOn: '2026-12-20', endsOn: '2026-12-22', payment: '', paymentNote: '', note: '',
}

const item = (fields: Partial<CrewWorkItem>): CrewWorkItem => ({ key: 'quote:1:0', name: '配管配線', brandModel: '', unit: '式', quantityMilli: 1000, note: '', changeOrderNumber: 0, changeOrderTitle: '', changeOrderReason: '', approvedOn: '', ...fields })

const extra = item({ key: 'change_order:5:0', name: '追加項目 1', changeOrderNumber: 1, changeOrderTitle: '加迴路', extraPay: 'open' })

const crew: ShareCrew = {
  trade: '水電', crewName: '阿明', startsOn: '2026-12-20', endsOn: '2026-12-22', note: '', siteRules: '', confirmedAt: '2026-12-10T02:00:00Z', confirmedBy: '阿明', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [],
  work: { hasConfirmedQuote: true, items: [item({})] }, workOrders: [order],
}

function show(shown: ShareCrew, answered: Partial<ShareWorkOrder> = {}) {
  const after = { ...shown, workOrders: shown.workOrders?.map((old) => (old.id === order.id ? { ...old, ...answered } : old)) }
  const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: after }
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(view), { status: 200, headers: { 'Content-Type': 'application/json' } }))))
  function Page() {
    const [current, setCurrent] = useState(shown)
    return <CrewView token="abc" crew={current} address="" onUpdated={(updated) => updated.kind === 'crew' && updated.crew && setCurrent(updated.crew)} />
  }
  return render(<Page />).container
}

const orderCard = () => screen.getByRole('region', { name: '發包單' })

function blocksBefore(container: HTMLElement, label: string): number {
  const blocks = [...container.querySelector('.crew-share')!.children]
  return blocks.findIndex((block) => block.contains(screen.getByRole('region', { name: label })))
}

describe('CrewView work orders', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T02:00:00Z') })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('says which work is not in the work order, beside the order and in the work list', () => {
    show({ ...crew, work: { hasConfirmedQuote: true, items: [item({}), extra, { ...extra, key: 'change_order:6:0', name: '換面板', extraPay: 'none' }] } })
    const outside = within(orderCard()).getByRole('list', { name: '不在這張發包單' })
    expect(within(outside).getAllByRole('listitem').map((line) => line.textContent)).toEqual(['追加項目 1 1 式：工錢另議', '換面板 1 式：不另計工錢'])
    const work = screen.getByRole('region', { name: '施工項目' })
    expect(work).toHaveTextContent('3 項要做，1 項工錢另議')
    expect(within(work).getAllByText('不在這張發包單，工錢另議')).toHaveLength(1)
    expect(within(work).getAllByText('不另計工錢')).toHaveLength(1)
  })

  it('keeps the confirmed order and its result where the crew tapped', async () => {
    const container = show(crew, { confirmedAt: '2026-12-15T02:00:00Z', confirmedBy: '阿明' })
    const place = blocksBefore(container, '發包單')
    fireEvent.click(within(orderCard()).getByRole('button', { name: '發包單我確認' }))
    const result = await within(orderCard()).findByRole('status')
    expect(result).toHaveTextContent('✓ 已確認')
    expect(result).toHaveTextContent('NT$ 150,000')
    expect(blocksBefore(container, '發包單')).toBe(place)
    expect(within(orderCard()).getByText('配管配線')).toBeInTheDocument()
    expect(within(orderCard()).queryByRole('button', { name: '發包單我確認' })).toBeNull()
    expect(screen.getByText('5 天後進場，現在不用做什麼')).toBeInTheDocument()
  })

  it('keeps what the crew said where they said it', async () => {
    const container = show(crew, { objection: '清運沒算', objectedBy: '阿明', objectedAt: '2026-12-15T02:00:00Z' })
    const place = blocksBefore(container, '發包單')
    fireEvent.click(within(orderCard()).getByRole('button', { name: '內容不對，跟設計師說' }))
    fireEvent.change(screen.getByLabelText('哪裡不對？'), { target: { value: '清運沒算' } })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    expect(await within(orderCard()).findByText('「清運沒算」')).toBeInTheDocument()
    expect(within(orderCard()).getByText('✓ 已告訴設計師')).toBeInTheDocument()
    expect(blocksBefore(container, '發包單')).toBe(place)
  })

  it('puts what the crew said beside what the designer changed', async () => {
    const fixed: ShareWorkOrder = { ...order, id: 6, total: 158000, asked: { objection: '清運沒算', objectedBy: '阿明', objectedAt: '2026-12-14T02:00:00Z', before: order }, lines: [...order.lines, { name: '清運', space: '', unit: '車', quantityMilli: 1000, unitPrice: 0 }] }
    const { unmount } = render(<CrewView token="abc" crew={{ ...crew, workOrders: [fixed] }} address="" onUpdated={vi.fn()} />)
    const answer = within(orderCard()).getByRole('region', { name: '設計師的修改' })
    expect(answer).toHaveTextContent('已照您說的修改，請再確認')
    expect(answer).toHaveTextContent('您說：「清運沒算」')
    expect(within(answer).getAllByRole('listitem').map((line) => line.textContent?.replaceAll('\u00a0', ' '))).toEqual(['合計：NT$ 150,000 改成 NT$ 158,000', '新增：清運 1 車'])
    unmount()
    render(<CrewView token="abc" crew={{ ...crew, workOrders: [{ ...fixed, total: order.total, lines: order.lines }] }} address="" onUpdated={vi.fn()} />)
    await waitFor(() => expect(screen.getByRole('region', { name: '設計師的修改' })).toHaveTextContent('設計師看過了，內容沒有改'))
    expect(screen.queryByText(/已照您說的修改/)).toBeNull()
  })
})
