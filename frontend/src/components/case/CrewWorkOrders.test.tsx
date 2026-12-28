import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { CrewAssignment, CrewWorkOrder, WorkOrderLine } from '../../api/types.ts'
import CrewWorkOrders from './CrewWorkOrders.tsx'
import { workOrdersApi } from '../../api/workOrders.ts'

const save = vi.spyOn(workOrdersApi, 'save')
const skip = vi.spyOn(workOrdersApi, 'skip')
const withdraw = vi.spyOn(workOrdersApi, 'withdraw')

const line: WorkOrderLine = { name: '雙插座', space: '客廳', unit: '個', quantityMilli: 12_000, unitPrice: 450, sourceKey: '', changeOrderNumber: 0 }
const added: WorkOrderLine = { name: '單切開關', space: '', unit: '個', quantityMilli: 2000, unitPrice: 0, sourceKey: 'change_order:3:0', changeOrderNumber: 1 }
const order: CrewWorkOrder = {
  id: 5, series: 0, version: 1, total: 5400, createdAt: '2026-12-20T02:00:00Z', confirmedAt: null, confirmedBy: '', objection: '', objectedBy: '', objectedAt: null,
  mode: 'unit', lines: [line], lumpSum: 0, withMaterials: true, startsOn: '2026-12-28', endsOn: '2026-12-30', payment: '', paymentNote: '', note: '',
}

function show(fields: Partial<CrewAssignment>) {
  const assignment = { id: 9, agreedPay: 5400, dayRate: null, startsOn: '2026-12-28', endsOn: '2026-12-30', ...fields } as CrewAssignment
  const run = async (action: () => Promise<unknown>) => {
    await action()
    return true
  }
  const onSaved = vi.fn()
  render(<CrewWorkOrders assignment={assignment} who="阿明" run={run} startsOpen={false} offered asking={false} onSaved={onSaved} onSend={vi.fn()} />)
  return onSaved
}

beforeEach(() => {
  for (const spy of [save, skip, withdraw]) {
    spy.mockReset().mockResolvedValue({} as CrewAssignment)
  }
})

it('appends change-order lines to an order the crew has not confirmed yet', async () => {
  const onSaved = show({ workOrders: [order], workOrderExtras: [added] })
  fireEvent.click(screen.getByRole('button', { name: '加進發包單' }))
  const form = await screen.findByRole('form', { name: '修改發包單' })
  fireEvent.click(within(form).getByRole('button', { name: '存發包單' }))
  expect(within(form).getByRole('alert')).toHaveTextContent('「單切開關」請填單價')
  expect(save).not.toHaveBeenCalled()
  fireEvent.change(within(form).getByLabelText('單切開關單價'), { target: { value: '500' } })
  fireEvent.click(within(form).getByRole('button', { name: '存發包單' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalled())
  expect(save).toHaveBeenCalledWith(9, expect.objectContaining({ extra: false, basedOn: 5, lines: [line, { ...added, unitPrice: 500 }] }))
})

it('starts a separate extra once the crew confirmed the order', async () => {
  show({ workOrders: [{ ...order, confirmedAt: '2026-12-20T03:00:00Z', confirmedBy: '阿明' }], workOrderExtras: [added] })
  fireEvent.click(screen.getByRole('button', { name: '加進發包單' }))
  fireEvent.change(screen.getByLabelText('單切開關單價'), { target: { value: '500' } })
  fireEvent.click(screen.getByRole('button', { name: '存發包單' }))
  await waitFor(() => expect(save).toHaveBeenCalledWith(9, expect.objectContaining({ extra: true, basedOn: 0, lines: [{ ...added, unitPrice: 500 }] })))
})

it('keeps the form and says why when the crew confirmed in the meantime', async () => {
  save.mockRejectedValue(new Error('發包單剛更新過'))
  const onSaved = show({ workOrders: [order] })
  fireEvent.click(screen.getByRole('button', { name: '修改發包單' }))
  fireEvent.change(screen.getByLabelText('客廳・雙插座單價'), { target: { value: '480' } })
  fireEvent.click(screen.getByRole('button', { name: '存發包單' }))
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(screen.getByLabelText('客廳・雙插座單價')).toHaveValue('480')
  expect(onSaved).not.toHaveBeenCalled()
})

it('takes back an unconfirmed order only after asking, and can dismiss the hint', async () => {
  show({ workOrders: [order], workOrderExtras: [added] })
  fireEvent.click(screen.getByRole('button', { name: '不用加' }))
  await waitFor(() => expect(skip).toHaveBeenCalledWith(9, ['change_order:3:0']))
  const back = screen.getByRole('button', { name: '收回發包單' })
  await waitFor(() => expect(back).toBeEnabled())
  fireEvent.click(back)
  expect(withdraw).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '確定收回' }))
  await waitFor(() => expect(withdraw).toHaveBeenCalledWith(9, 5))
})
