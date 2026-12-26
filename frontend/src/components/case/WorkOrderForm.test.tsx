import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { crewPricesApi } from '../../api/crewPrices.ts'
import { blankLine, type WorkOrderForm as Form } from '../../lib/workOrders.ts'
import WorkOrderForm from './WorkOrderForm.tsx'

const line = (name: string, unitPrice: string) => ({ ...blankLine(), name, quantity: '2', price: unitPrice })

it('brings back a line removed by mistake, with the amounts typed on it', () => {
  const initial: Form = { extra: false, basedOn: 0, mode: 'unit', lines: [line('配管', '1000'), line('配線', '500')], lumpSum: '', withMaterials: null, startsOn: '', endsOn: '', payment: '', percents: { entry: '', finish: '', acceptance: '' }, paymentNote: '', note: '' }
  render(<WorkOrderForm initial={initial} who="阿明" confirmed={false} onSave={vi.fn()} onCancel={vi.fn()} />)
  const lines = () => within(screen.getAllByRole('list')[0]).getAllByRole('listitem').length
  expect(screen.getByText('合計').parentElement).toHaveTextContent(/3,000/)
  fireEvent.click(screen.getByRole('button', { name: /配管/ }))
  fireEvent.click(screen.getByRole('button', { name: '移除配管' }))
  expect(lines()).toBe(1)
  fireEvent.click(screen.getByRole('button', { name: /^復原/ }))
  expect(lines()).toBe(2)
  expect(screen.getByText('合計').parentElement).toHaveTextContent(/3,000/)
})

it('fills the prices from what the crew wrote, keeps the other terms, and records the message in the case', async () => {
  vi.spyOn(crewPricesApi, 'list').mockResolvedValue({ location: '台北市', requests: [], materials: [] })
  const paste = vi.spyOn(crewPricesApi, 'paste').mockResolvedValue({ location: '', requests: [], materials: [] })
  const initial: Form = { extra: false, basedOn: 0, mode: 'lump', lines: [line('配管', ''), line('配線', '')], lumpSum: '9', withMaterials: null, startsOn: '2027-01-05', endsOn: '2027-01-08', payment: 'on_finish', percents: { entry: '', finish: '', acceptance: '' }, paymentNote: '', note: '先拆舊管' }
  render(<WorkOrderForm initial={initial} who="阿明" confirmed={false} pasteFor={{ caseId: 7, trade: '水電', crewName: '阿明' }} onSave={vi.fn()} onCancel={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: '貼上師傅傳的報價' }))
  fireEvent.change(await screen.findByLabelText('師傅傳的文字'), { target: { value: '配管 2式 @1200\n配線 2式 @500\n連工帶料\n清運另計' } })
  fireEvent.click(screen.getByRole('button', { name: '一項一項看' }))
  fireEvent.click(screen.getByRole('button', { name: '帶進發包單' }))
  await waitFor(() => expect(screen.getByText('合計').parentElement).toHaveTextContent(/3,400/))
  expect(paste).toHaveBeenCalledWith(7, expect.objectContaining({ requestId: 0, trade: '水電', crewContactId: 0, crewName: '阿明', withMaterials: true, remark: '清運另計' }))
  expect(screen.getByRole('button', { name: '含料' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByLabelText('預計進場')).toHaveValue('2027-01-05')
  expect(screen.getByText(/清運另計/)).toBeInTheDocument()
})
