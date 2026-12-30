import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { VendorOrder, VendorStatement } from '../api/types.ts'
import { heldServer } from '../test/heldServer.ts'
import { lineOf, statementOf } from '../test/vendorCheck.ts'
import VendorCheckPage from './VendorCheckPage.tsx'

const read = 'GET /vendor-checks/statement'
const tiles = lineOf(1, 12000)
const grout = lineOf(2, 1850, { item: '填縫劑', caseId: 2, caseName: '王宅', site: '王宅' })
const order: VendorOrder = { id: 9, caseId: 1, caseName: '林宅', site: '林宅', vendor: '大同磁磚', trade: '泥作', item: '門檻石', note: '', orderedOn: '2026-12-01', expectedOn: '', arrivedOn: '2026-12-04' }

function open(first: VendorStatement, answers: Parameters<typeof heldServer>[0] = {}, path = '/money/vendors?month=2026-12&vendor=大同磁磚') {
  const now = { statement: first }
  const server = heldServer({ [read]: () => ({ body: now.statement }), 'PUT /vendor-checks': { body: {} }, ...answers })
  render(
    <MemoryRouter initialEntries={[path]}>
      <VendorCheckPage />
    </MemoryRouter>,
  )
  return { server, now }
}

const tick = (name: RegExp) => fireEvent.click(screen.getByRole('checkbox', { name }))
const lastSave = (server: ReturnType<typeof heldServer>) => server.sent('PUT', '/vendor-checks').at(-1)?.body

describe('VendorCheckPage', () => {
  it('lists the shops of the month and leaves other payees folded', async () => {
    const shop = { name: '大同磁磚', names: ['大同磁磚'], supplier: true, unpaid: 2, owed: 13850, cases: 2, orders: 1, ticked: 1, started: true, paidSum: 0 }
    open(statementOf(), { 'GET /vendor-checks?month=2026-12': { body: { today: '2026-12-26', month: '2026-12', vendors: [shop, { ...shop, name: '阿明', supplier: false, started: false }] } } }, '/money/vendors?month=2026-12')
    const row = await screen.findByRole('link', { name: /大同磁磚/ })
    expect(row).toHaveTextContent('2 案，2 筆還沒付，1 筆訂貨還沒記金額')
    expect(row).toHaveTextContent('對到一半，勾了 1 筆')
    expect(screen.getByText('不在上面？看其他付款對象')).toBeInTheDocument()
  })

  it('moves the statement month with the shared stepper', async () => {
    const { server } = open(statementOf(), { 'GET /vendor-checks?month=2026-12': { body: { today: '2026-12-26', month: '2026-12', vendors: [] } }, 'GET /vendor-checks?month=2026-11': { body: { today: '2026-12-26', month: '2026-11', vendors: [] } } }, '/money/vendors?month=2026-12')
    fireEvent.click(screen.getByRole('button', { name: '上一個月：2026 年 11 月' }))
    expect(await screen.findByText(/11 月沒有材料行的帳/)).toBeInTheDocument()
    expect(screen.getByLabelText('帳單月份')).toHaveValue('2026-11')
    expect(server.sent('GET', '/vendor-checks?month=2026-11')).toHaveLength(1)
  })

  it('keeps every tick, then pays all ticked lines once it matches and can undo', async () => {
    const paid = statementOf({ lines: [{ ...tiles, paidOn: '2026-12-26' }, grout], paid: [{ id: 7, total: 12000, count: 1, method: 'cash', paidOn: '2026-12-26' }] })
    const { server } = open(statementOf({ lines: [tiles, grout] }), { 'POST /vendor-checks/paid': { body: paid }, 'POST /vendor-checks/7/undo': { body: statementOf({ lines: [{ ...tiles, ticked: true }, grout], total: 12000 }) } })
    fireEvent.change(await screen.findByLabelText('帳單合計'), { target: { value: '12000' } })
    expect(screen.queryByRole('button', { name: /對起來了/ })).not.toBeInTheDocument()
    tick(/拋光磚/)
    await waitFor(() => expect(lastSave(server)).toEqual({ vendor: '大同磁磚', month: '2026-12', total: 12000, asks: [], lines: [{ expenseId: 1, ticked: true, vendorAmount: null }] }))
    fireEvent.click(screen.getByRole('button', { name: /對起來了，付 NT\$ 12,000/ }))
    fireEvent.click(screen.getByRole('button', { name: '現金' }))
    fireEvent.click(screen.getByRole('button', { name: '付好了，1 筆記成已付' }))
    const stamp = await screen.findByRole('region', { name: '這張帳單付好了' })
    expect(stamp).toHaveTextContent('12/26 現金付了 1 筆')
    expect(server.sent('POST', '/vendor-checks/paid')[0].body).toMatchObject({ total: 12000, method: 'cash', expenses: [{ id: 1, amount: 12000 }] })
    fireEvent.click(within(stamp).getByRole('button', { name: /復原付款/ }))
    expect(await screen.findByText('✓ NT$ 12,000 改回還沒付')).toBeInTheDocument()
  })

  it('notes another amount and puts it in the message to the shop', async () => {
    const { server } = open(statementOf({ lines: [tiles], total: 13500 }))
    fireEvent.click(await screen.findByRole('button', { name: /不同？拋光磚/ }))
    fireEvent.change(screen.getByLabelText('帳單寫多少（NT$）'), { target: { value: '13500' } })
    fireEvent.click(screen.getByRole('button', { name: '記下差額' }))
    expect(await screen.findByText(/多 1,500/)).toBeInTheDocument()
    await waitFor(() => expect(lastSave(server)).toMatchObject({ lines: [{ expenseId: 1, ticked: true, vendorAmount: 13500 }] }))
    const line = screen.getByRole('link', { name: /LINE 問大同磁磚/ })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('12/3 林宅「拋光磚」：帳單 NT$ 13,500，我這邊是 NT$ 12,000')
  })

  it('turns an arrived order into an unpaid expense and ticks it', async () => {
    const recorded = statementOf({ lines: [lineOf(5, 2400, { item: '門檻石', fromOrder: true, ticked: true })] })
    const { server, now } = open(statementOf({ orders: [order] }), {
      'POST /material-orders/9/expense': () => {
        now.statement = recorded
        return { body: { id: 9, expenseId: 5 } }
      },
    })
    fireEvent.change(await screen.findByLabelText('門檻石 帳單上的金額'), { target: { value: '2400' } })
    fireEvent.click(screen.getByRole('button', { name: /記成支出並勾起來/ }))
    expect(await screen.findByRole('checkbox', { name: /門檻石/ })).toBeChecked()
    expect(server.sent('POST', '/material-orders/9/expense')[0].body).toMatchObject({ amount: 2400, paid: false, paidOn: '', spentOn: '2026-12-04', payee: '大同磁磚' })
    expect(lastSave(server)).toMatchObject({ lines: [{ expenseId: 5, ticked: true }] })
  })

  it('keeps a line nobody knows as a question, and warns about one that looks the same', async () => {
    const { server } = open(statementOf({ lines: [grout] }))
    fireEvent.click(await screen.findByRole('button', { name: /帳單上有，這裡沒有的/ }))
    fireEvent.change(screen.getByLabelText('帳單上寫什麼'), { target: { value: '運費' } })
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '1850' } })
    expect(screen.getByText(/王宅「填縫劑」也是 1,850/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '不知道，先列著問廠商' }))
    await waitFor(() => expect(lastSave(server)).toMatchObject({ asks: [{ what: '運費', amount: 1850, on: '' }] }))
    fireEvent.click(screen.getByRole('button', { name: '拿掉：運費' }))
    expect(await screen.findByRole('button', { name: '復原「運費」' })).toBeInTheDocument()
  })

  it('shows the newest lines when something changed before paying', async () => {
    const { now } = open(statementOf({ lines: [{ ...tiles, ticked: true }], total: 12000 }), {
      'POST /vendor-checks/paid': () => {
        now.statement = statementOf({ lines: [{ ...tiles, amount: 12500, ticked: true }], total: 12000 })
        return { status: 409, body: { error: 'wrong_state', message: '款項剛剛改過，這次沒有記' } }
      },
    })
    fireEvent.click(await screen.findByRole('button', { name: /對起來了/ }))
    fireEvent.click(screen.getByRole('button', { name: /付好了/ }))
    expect(await screen.findByText('款項剛剛改過，這次沒有記')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /對起來了/ })).not.toBeInTheDocument()
  })

  it('corrects the expense to what the shop billed and can take it back', async () => {
    const expense = { id: 1, caseId: 1, amount: 12000, payee: '大同磁磚', spentOn: '2026-12-03', trade: '泥作', note: '拋光磚', paid: false, paidOn: '', photoIds: [8], reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '' }
    const { server, now } = open(statementOf({ lines: [{ ...tiles, ticked: true, vendorAmount: 13500 }], total: 13500 }), {
      'GET /cases/1/expenses': { body: [expense] },
      'PUT /expenses/1': () => {
        now.statement = statementOf({ lines: [{ ...tiles, amount: 13500, ticked: true }], total: 13500 })
        return { body: expense }
      },
    })
    fireEvent.click(await screen.findByRole('button', { name: /帳單才對，改成 13,500/ }))
    expect(await screen.findByRole('button', { name: /對起來了，付 NT\$ 13,500/ })).toBeInTheDocument()
    expect(server.sent('PUT', '/expenses/1')[0].body).toMatchObject({ amount: 13500, photoIds: [8], note: '拋光磚' })
    fireEvent.click(screen.getByRole('button', { name: '復原' }))
    await waitFor(() => expect(server.sent('PUT', '/expenses/1')[1]?.body).toMatchObject({ amount: 12000 }))
  })

  it('says so when a tick was not kept and saves it again', async () => {
    const { server } = open(statementOf({ lines: [tiles] }))
    await screen.findByRole('checkbox', { name: /拋光磚/ })
    server.fail('PUT /vendor-checks')
    tick(/拋光磚/)
    expect(await screen.findByText('剛才勾的還沒存到')).toBeInTheDocument()
  })

  it('leaves nothing about the shop on the phone', async () => {
    const { server } = open(statementOf({ lines: [tiles], bankAccount: { bankCode: '822', bankName: '中國信託', accountNo: '123456789012', holder: '大同' } }))
    await screen.findByRole('checkbox', { name: /拋光磚/ })
    tick(/拋光磚/)
    await waitFor(() => expect(lastSave(server)).toBeDefined())
    const kept = JSON.stringify({ ...localStorage, ...sessionStorage })
    expect(kept).not.toMatch(/123456789012|大同磁磚/)
  })
})
