import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Appointment, BeforeAfterPair, Case, ClientItem, MaterialOrder } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { heldServer } from '../../test/heldServer.ts'
import { settleEffects } from '../../test/settle.ts'
import CaseBeforeAfter from './CaseBeforeAfter.tsx'
import CaseClientItems from './CaseClientItems.tsx'
import CaseMaterialOrders from './CaseMaterialOrders.tsx'
import ClientAppointments from './ClientAppointments.tsx'

const caseData = { id: 3, name: '林宅', clientName: '王太太', address: '台北市信義路 1 號' } as Case

const noSize = { plan: '', brandModel: '', widthMm: 0, depthMm: 0, heightMm: 0, voltage: '', photoIds: [], gaps: [], revision: 0, by: '', at: null, used: null, changed: false } as ClientItem['size']
const clientItem = (id: number, name: string): ClientItem => ({ id, caseId: 3, name, quantity: 1, specNote: '', neededBy: '', trade: '', status: 'pending', statusBy: '', statusAt: null, createdAt: '', needsSize: false, size: noSize })
const order = (id: number, item: string): MaterialOrder => ({ id, caseId: 3, item, vendor: '', note: '', trade: '', orderedOn: '2026-12-15', expectedOn: '', arrivedOn: '', crewStartsOn: '', warnings: [], expenseId: null, expenseAmount: 0, selectionId: null, createdAt: '' })
const appointment = (id: number, title: string): Appointment => ({ id, caseId: 3, caseName: '林宅', createdAt: '', startsOn: todayInTaipei(), startsAt: '', title, place: '', note: '', agreed: false, reply: null })
const pair = (id: number, space: string): BeforeAfterPair => ({ id, caseId: 3, space, beforePhotoId: 21, afterPhotoId: 22, position: id })

type Section = { name: string; element: ReactElement; list: string; body: unknown; put: string; edit: string; field: string; folded?: boolean }

const sections: Section[] = [
  {
    name: 'client-supplied items',
    element: <CaseClientItems caseData={caseData} onChanged={() => undefined} />,
    list: 'GET /cases/3/client-items',
    body: { items: [clientItem(1, '嵌燈'), clientItem(2, '冰箱')], progressToken: 'tok', trades: [] },
    put: 'PUT /client-items/1',
    edit: '編輯',
    field: '冰箱',
  },
  {
    name: 'material orders',
    element: <CaseMaterialOrders caseData={caseData} onChanged={() => undefined} />,
    list: 'GET /cases/3/material-orders',
    body: { orders: [order(1, '地磚'), order(2, '龍頭')], trades: [] },
    put: 'PUT /material-orders/1',
    edit: '編輯',
    field: '龍頭',
    folded: true,
  },
  {
    name: 'client visits',
    element: <ClientAppointments caseData={caseData} />,
    list: 'GET /cases/3/appointments',
    body: { appointments: [appointment(1, '丈量'), appointment(2, '看磁磚')], progressToken: 'tok' },
    put: 'PUT /appointments/1',
    edit: '修改',
    field: '看磁磚',
  },
  {
    name: 'before and after pairs',
    element: <CaseBeforeAfter caseData={caseData} />,
    list: 'GET /cases/3/before-after',
    body: { pairs: [pair(1, '客廳'), pair(2, '玄關')], photos: [{ id: 21, source: 'site_log', label: '施工日誌', takenOn: '2026-11-01' }, { id: 22, source: 'site_log', label: '施工日誌', takenOn: '2026-12-10' }] },
    put: 'PUT /before-after/1',
    edit: '修改',
    field: '玄關',
  },
]

describe('a save that answers after the next edit was opened', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each(sections)('leaves the open form and its typing alone in $name', async ({ element, list, body, put, edit, field, folded }) => {
    const api = heldServer({ [list]: { body }, [put]: { body: {} } })
    const release = api.hold(put)
    render(element, { wrapper: MemoryRouter })
    const waysToEdit = () => screen.getAllByRole('button', { name: new RegExp(`^(${edit}|更多：)`) })
    const editFirst = () => {
      fireEvent.click(waysToEdit()[0])
      const inMenu = screen.queryByRole('menuitem', { name: edit })
      if (inMenu) {
        fireEvent.click(inMenu)
      }
    }
    if (folded) {
      await waitFor(() => expect(screen.getAllByRole('button', { expanded: false })).toHaveLength(2))
      screen.getAllByRole('button', { expanded: false }).forEach((row) => fireEvent.click(row))
    }
    await waitFor(() => expect(waysToEdit()).toHaveLength(2))
    editFirst()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    editFirst()
    fireEvent.change(screen.getByDisplayValue(field), { target: { value: `${field}改` } })
    const loads = api.sent('GET', list.slice(4)).length
    release()
    await waitFor(() => expect(api.sent('GET', list.slice(4)).length).toBeGreaterThan(loads))
    await settleEffects()
    expect(screen.getByDisplayValue(`${field}改`)).toBeInTheDocument()
  })
})
