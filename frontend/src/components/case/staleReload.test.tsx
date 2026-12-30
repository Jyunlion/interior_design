import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case } from '../../api/types.ts'
import { heldServer } from '../../test/heldServer.ts'
import { completeStudio } from '../../test/studio.ts'
import { settleEffects } from '../../test/settle.ts'
import CaseClientItems from './CaseClientItems.tsx'
import CaseCrewClaims from './CaseCrewClaims.tsx'
import CaseCrewIssues from './CaseCrewIssues.tsx'
import CaseHandover from './CaseHandover.tsx'
import CaseMaterialOrders from './CaseMaterialOrders.tsx'
import CaseRepairs from './CaseRepairs.tsx'
import ExpensesTab from './ExpensesTab.tsx'
import MeetingsTab from './MeetingsTab.tsx'
import PaymentsTab from './PaymentsTab.tsx'
import SelectionsToOrder from './SelectionsToOrder.tsx'
import WaitingOnClient from './WaitingOnClient.tsx'

const caseData = { id: 7, name: '王宅', clientName: '王小姐', address: '', summary: { contractTotal: 100000, paidTotal: 0 } } as Case
const nothing = () => undefined

function show(tab: ReactElement) {
  return render(tab, { wrapper: MemoryRouter })
}

async function arriveLate(arrive: () => void) {
  arrive()
  await settleEffects()
}

afterEach(() => vi.unstubAllGlobals())

describe('a list asked for before an edit that arrives after it', () => {
  it('keeps a meeting note that was just written', async () => {
    const list = 'GET /cases/7/meetings'
    const notes: object[] = []
    const server = heldServer({
      [list]: () => ({ body: [...notes] }),
      'POST /cases/7/meetings': () => {
        notes.push({ id: 1, caseId: 7, heldOn: '2026-12-20', title: '廚房討論', attendees: '', body: '改 L 型', status: 'draft', shareToken: '' })
        return { status: 201, body: notes[0] }
      },
    })
    const arrive = server.delayNext(list)
    show(<MeetingsTab caseData={caseData} />)
    fireEvent.click(await screen.findByRole('button', { name: '新增會議紀錄' }))
    fireEvent.change(screen.getByLabelText('主題'), { target: { value: '廚房討論' } })
    fireEvent.change(screen.getByLabelText('決議事項'), { target: { value: '改 L 型' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('廚房討論')).toBeVisible()
    await arriveLate(arrive)
    expect(screen.getByText('廚房討論')).toBeVisible()
  })

  it('keeps a client item that was just added', async () => {
    const list = 'GET /cases/7/client-items'
    const size = { plan: 'spec', brandModel: '', widthMm: 600, depthMm: 600, heightMm: 850, voltage: '220', photoIds: [], gaps: [], revision: 1, by: 'client', at: '2026-12-20T00:00:00Z', used: null, changed: false }
    const item = (id: number, name: string) => ({ id, caseId: 7, name, quantity: 1, specNote: '', neededBy: '', trade: '', status: 'pending', statusBy: '', statusAt: null, createdAt: '', needsSize: false, size })
    const items = [item(1, '洗碗機')]
    const add = (name: string) => {
      fireEvent.click(screen.getByRole('button', { name: '＋ 新增自備品' }))
      fireEvent.change(screen.getByLabelText('品名'), { target: { value: name } })
      fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    }
    const server = heldServer({
      [list]: () => ({ body: { items: [...items], progressToken: '', trades: [] } }),
      'POST /cases/7/client-items': () => {
        items.push(item(items.length + 1, items.length === 1 ? '冰箱' : '烤箱'))
        return { status: 201, body: items.at(-1) }
      },
    })
    show(<CaseClientItems caseData={caseData} onChanged={nothing} />)
    await screen.findAllByText('洗碗機')
    const arrive = server.delayNext(list)
    add('冰箱')
    await screen.findByRole('button', { name: '＋ 新增自備品' })
    add('烤箱')
    expect(await screen.findByRole('button', { name: '編輯：烤箱' })).toBeVisible()
    await arriveLate(arrive)
    expect(screen.getByRole('button', { name: '編輯：烤箱' })).toBeVisible()
  })

  it('keeps a material order marked as arrived', async () => {
    const list = 'GET /cases/7/material-orders'
    const order = { id: 1, caseId: 7, item: '地磚', vendor: '大同', note: '', trade: '', orderedOn: '2026-12-15', expectedOn: '', arrivedOn: '', crewStartsOn: '', warnings: [], expenseId: null, expenseAmount: 0, selectionId: null, createdAt: '' }
    const server = heldServer({
      [list]: () => ({ body: { orders: [{ ...order }], trades: [] } }),
      'POST /material-orders/1/arrive': () => {
        order.arrivedOn = '2026-12-20'
        return { body: order }
      },
    })
    const view = show(<CaseMaterialOrders caseData={caseData} refresh={0} onChanged={nothing} />)
    fireEvent.click(await screen.findByRole('button', { name: /^地磚/ }))
    const arrived = screen.getByRole('button', { name: '已到貨：地磚' })
    const arrive = server.delayNext(list)
    view.rerender(<CaseMaterialOrders caseData={caseData} refresh={1} onChanged={nothing} />)
    fireEvent.click(arrived)
    expect(await screen.findByRole('button', { name: '記成支出：地磚' })).toBeVisible()
    await arriveLate(arrive)
    expect(screen.getByRole('button', { name: '記成支出：地磚' })).toBeVisible()
    expect(screen.queryByRole('button', { name: '已到貨：地磚' })).toBeNull()
  })

  it('keeps a selection that goes back to be ordered', async () => {
    const list = 'GET /cases/7/selection-orders'
    const tile = { selectionId: 1, location: '客浴', item: '地磚', spec: '霧面灰', trade: '泥作', vendor: '大同', leadDays: 14, crewStartsOn: '', orderBy: '', priceUnsigned: false, previouslyItem: '' }
    let bySelf = true
    const server = heldServer({
      [list]: () => ({ body: { toOrder: bySelf ? [] : [tile], crewSupplied: bySelf ? [tile] : [] } }),
      'PUT /cases/7/selection-crew-supplied': () => {
        bySelf = false
        return { body: null }
      },
    })
    const view = show(<SelectionsToOrder caseId={7} refresh={0} open onClose={nothing} onChanged={nothing} />)
    fireEvent.click(await screen.findByText('師傅自備 1 項'))
    const arrive = server.delayNext(list)
    view.rerender(<SelectionsToOrder caseId={7} refresh={1} open onClose={nothing} onChanged={nothing} />)
    fireEvent.click(screen.getByRole('button', { name: /^改成要訂/ }))
    expect(await screen.findByText('還沒下訂 1 項')).toBeVisible()
    await arriveLate(arrive)
    expect(screen.getByText('還沒下訂 1 項')).toBeVisible()
  })

  it('keeps the site issues of the case on the screen', async () => {
    const issue = (id: number, caseId: number, description: string) => ({ id, caseId, crewAssignmentId: 9, trade: '水電', crewName: '阿明', reporter: '阿明', description, waiting: true, status: 'open', reply: '', todoId: null, todoDone: false, changeOrderId: null, changeOrderNumber: 0, changeOrderStatus: '', createdAt: '2026-12-13T02:00:00Z', handledAt: null, lineSentAt: null, photoIds: [] })
    const server = heldServer({ 'GET /cases/7/crew-issues': { body: [issue(1, 7, '浴室漏水')] }, 'GET /cases/8/crew-issues': { body: [issue(2, 8, '樑位太低')] } })
    const arrive = server.delayNext('GET /cases/7/crew-issues')
    const view = show(<CaseCrewIssues caseId={7} caseName="林宅" />)
    view.rerender(<CaseCrewIssues caseId={8} caseName="陳宅" />)
    expect(await screen.findByText('樑位太低')).toBeVisible()
    await arriveLate(arrive)
    expect(screen.getByText('樑位太低')).toBeVisible()
    expect(screen.queryByText('浴室漏水')).toBeNull()
  })

  it('keeps both repairs marked as handled', async () => {
    const list = 'GET /cases/7/repairs'
    const repairs = [1, 2].map((id) => ({ id, caseId: 7, location: `房間${id}`, description: '滲水', reporter: '王小姐', status: 'open', photoIds: [], createdAt: '2026-12-13T02:00:00Z' }))
    const handled = (id: number) => () => {
      repairs[id - 1].status = 'handled'
      return { body: repairs[id - 1] }
    }
    const server = heldServer({
      [list]: () => ({ body: repairs.map((repair) => ({ ...repair })) }),
      'POST /repairs/1/handled': handled(1),
      'POST /repairs/2/handled': handled(2),
      'GET /cases/7/concealed-photos': { body: [] },
    })
    show(<CaseRepairs caseData={caseData} onChanged={nothing} />)
    const mark = () => screen.getAllByRole('button', { name: '標記已處理' })
    await screen.findByText('房間1')
    expect(screen.getAllByText('還沒處理')).toHaveLength(2)
    const arrive = server.delayNext(list)
    fireEvent.click(mark()[0])
    await waitFor(() => expect(server.sent('GET', '/cases/7/repairs')).toHaveLength(2))
    fireEvent.click(mark()[1])
    expect(await screen.findAllByRole('button', { name: '改回還沒處理' })).toHaveLength(2)
    await arriveLate(arrive)
    expect(screen.getAllByRole('button', { name: '改回還沒處理' })).toHaveLength(2)
  })
})

describe('a change shown without asking for the list again', () => {
  it('stays when an older list arrives, and that list is asked for again', async () => {
    const list = 'GET /cases/7/payments'
    const outlook = { hidden: false, estimates: { 1: '2027-01-21' } }
    const milestone = { id: 1, caseId: 7, position: 1, name: '開工款', amount: 100000, requestedAt: null, paidAt: null, paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [], kind: 'milestone', trigger: { kind: 'quote_confirmed', ready: true, metOn: '2026-12-01' } }
    const payments = () => ({ body: { milestones: [milestone], suggested: [], splitBase: { basis: 'contract', total: 100000 }, designFees: [], advances: [], unbilledAdvances: [], outlook: { ...outlook } } })
    const server = heldServer({
      [list]: payments,
      'PUT /cases/7/payment-outlook': () => {
        outlook.hidden = true
        return payments()
      },
      'POST /payments/1/request': { body: milestone },
      'GET /studio': { body: completeStudio },
      'GET /cases/7/': { body: [] },
    })
    show(<PaymentsTab caseData={caseData} onChanged={nothing} />)
    const toggle = await screen.findByRole('checkbox', { name: /大約什麼時候請款/ })
    const arrive = server.delayNext(list)
    fireEvent.click(screen.getByRole('button', { name: /^請款：/ }))
    await waitFor(() => expect(server.sent('GET', '/cases/7/payments')).toHaveLength(2))
    fireEvent.click(toggle)
    await waitFor(() => expect(toggle).not.toBeChecked())
    await arriveLate(arrive)
    expect(toggle).not.toBeChecked()
    expect(server.sent('GET', '/cases/7/payments')).toHaveLength(3)
  })

  it('keeps the handover link that was just made', async () => {
    const list = 'GET /cases/7/handover'
    let token = ''
    const items = [{ id: 1, caseId: 7, name: '大門鑰匙', quantity: '', note: '', status: 'pending' }]
    const server = heldServer({
      [list]: () => ({ body: { items: [...items], token, signedAt: null, sharedAt: null, lastRemindedAt: null, remindCount: 0 } }),
      'POST /cases/7/handover-items': { status: 201, body: items[0] },
      'POST /cases/7/handover-link': () => {
        token = 'tok'
        return { body: { token } }
      },
    })
    show(<CaseHandover caseData={caseData} />)
    const quickAdd = (await within(await screen.findByRole('region', { name: '交屋點交' })).findAllByRole('button', { name: /^＋/ }))[0]
    const arrive = server.delayNext(list)
    fireEvent.click(quickAdd)
    await waitFor(() => expect(server.sent('GET', '/cases/7/handover')).toHaveLength(2))
    fireEvent.click(screen.getByRole('button', { name: /連結/ }))
    await waitFor(() => expect(server.sent('POST', '/cases/7/handover-link')).toHaveLength(1))
    await settleEffects()
    await arriveLate(arrive)
    expect(document.body.innerHTML).toContain('/s/tok')
  })

  it('keeps an expired quote that was just extended', async () => {
    const list = 'GET /cases/7/client-todos'
    const quote = { kind: 'quote', title: '報價單 第 1 版', dueOn: '2026-01-05', overdue: true, token: 'q', targetId: 11, waitingDays: 3 }
    let current = quote
    const server = heldServer({
      [list]: () => ({ body: [current] }),
      'GET /cases/7/appointments': { body: { appointments: [] } },
      'PUT /quotes/11/valid-until': () => {
        current = { ...quote, dueOn: '2099-01-05', overdue: false }
        return { body: { validUntil: '2099-01-05', expired: false } }
      },
    })
    const view = show(<WaitingOnClient caseData={caseData} />)
    await screen.findByText(/已過期，業主不能簽/)
    const arrive = server.delayNext(list)
    view.rerender(<WaitingOnClient caseData={{ ...caseData }} />)
    fireEvent.click(screen.getByRole('button', { name: '延長 30 天' }))
    expect(await screen.findByRole('status')).toHaveTextContent('報價有效期限已延長')
    await arriveLate(arrive)
    expect(screen.queryByText(/已過期，業主不能簽/)).toBeNull()
  })

  it('keeps a crew claim that was just returned marked as handled', async () => {
    const list = 'GET /cases/7/crew-claims'
    const claim = { id: 4, caseId: 7, crewAssignmentId: 9, trade: '水電', crewName: '阿明', amount: 36000, description: '第一期', claimant: '阿明', status: 'pending', returnReason: '', expenseId: null, expensePaid: false, createdAt: '2026-12-13T02:00:00Z', resolvedAt: null, photoIds: [], resubmitted: false, resubmittedFrom: null }
    const server = heldServer({
      [list]: { body: [claim] },
      'POST /crew-claims/4/return': { body: { ...claim, status: 'returned', returnReason: '請扣掉材料' } },
      'POST /schedule/9/link': { body: { token: 'crewtoken' } },
    })
    const view = show(<CaseCrewClaims caseId={7} />)
    await screen.findByText('（1 筆待核對）')
    const arrive = server.delayNext(list)
    view.rerender(<CaseCrewClaims caseId={7} open={false} />)
    view.rerender(<CaseCrewClaims caseId={7} />)
    fireEvent.click(await screen.findByRole('button', { name: '退回' }))
    fireEvent.change(screen.getByRole('textbox', { name: /原因/ }), { target: { value: '請扣掉材料' } })
    fireEvent.submit(screen.getByRole('form', { name: /退回/ }))
    await waitFor(() => expect(screen.queryByText('（1 筆待核對）')).toBeNull())
    await arriveLate(arrive)
    expect(screen.queryByText('（1 筆待核對）')).toBeNull()
  })

  it('adds a crew claim to the expense total as soon as it is recorded', async () => {
    const claim = { id: 4, caseId: 7, crewAssignmentId: 9, trade: '水電', crewName: '阿明', amount: 36000, description: '第一期', claimant: '阿明', status: 'pending', returnReason: '', expenseId: null, expensePaid: false, createdAt: '2026-12-13T02:00:00Z', resolvedAt: null, photoIds: [], resubmitted: false, resubmittedFrom: null }
    const expenses: object[] = []
    heldServer({
      'GET /cases/7/crew-claims': { body: [claim] },
      'GET /cases/7/expenses': () => ({ body: [...expenses] }),
      'GET /cases/7/profit': { body: null },
      'GET /studio': { body: completeStudio },
      'GET /crew-contacts': { body: [] },
      'POST /crew-claims/4/record': () => {
        expenses.push({ id: 12, caseId: 7, spentOn: '2026-12-29', payee: '阿明', trade: '水電', amount: 36000, note: '第一期', paid: false, paidOn: '', photoIds: [], reimbursable: false })
        return { body: { ...claim, status: 'recorded', expenseId: 12, expenseAmount: 36000 } }
      },
      'POST /schedule/9/link': { body: { token: 'crewtoken' } },
    })
    show(
      <>
        <CaseCrewClaims caseId={7} />
        <ExpensesTab caseData={caseData} onChanged={nothing} />
      </>,
    )
    const total = () => screen.getByText('支出合計').closest('div')
    await waitFor(() => expect(total()).toHaveTextContent('NT$ 0'))
    fireEvent.click(await screen.findByRole('button', { name: '記成支出' }))
    fireEvent.submit(screen.getByRole('form', { name: '記成支出' }))
    await waitFor(() => expect(total()).toHaveTextContent('NT$ 36,000'))
  })
})
