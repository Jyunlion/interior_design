import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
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
