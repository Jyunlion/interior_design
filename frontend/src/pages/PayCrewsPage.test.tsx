import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CrewBankAccount, PayoutBoard } from '../api/types.ts'
import { heldServer } from '../test/heldServer.ts'
import { boardOf, payableOf, payeeOf, payoutOf } from '../test/payouts.ts'
import PayCrewsPage from './PayCrewsPage.tsx'

const account: CrewBankAccount = { bankCode: '822', bankName: '中國信託', accountNo: '901540123456', holder: '王大明' }
const mingItems = [payableOf(1, '阿明', 30000, '2026-12-23'), payableOf(2, '阿明', 12000, '2026-12-25', { caseId: 2, caseName: '林宅' })]
const chenItems = [payableOf(3, '陳師傅', 50000, '2026-12-27')]
const payees = [payeeOf('阿明', mingItems, { bankAccount: account }), payeeOf('陳師傅', chenItems, { contactId: undefined })]
const ming = payoutOf(11, '阿明', mingItems, { bankAccount: account })
const chen = payoutOf(12, '陳師傅', chenItems, { contactId: undefined })
const mingPaid = { ...ming, paidAt: '2026-12-25T02:00:00Z', paidOn: '2026-12-25' }
const chenPaid = { ...chen, paidAt: '2026-12-25T02:01:00Z', paidOn: '2026-12-25', byCash: true }
const choosing = boardOf({ payees, cashNow: 200000 })
const paying = boardOf({ payees, payouts: [ming, chen] })
const halfPaid = boardOf({ payees: [payees[1]], payouts: [mingPaid, chen] })
const allPaid = boardOf({ payouts: [mingPaid, chenPaid] })

function open(board: PayoutBoard, answers: Parameters<typeof heldServer>[0] = {}) {
  const server = heldServer({ 'GET /payouts': { body: board }, ...answers })
  const page = render(
    <MemoryRouter>
      <PayCrewsPage />
    </MemoryRouter>,
  )
  return Object.assign(server, { page })
}

const paidButton = (name: string) => screen.findByRole('button', { name })

describe('PayCrewsPage', () => {
  const writeText = vi.fn(() => Promise.resolve())

  beforeEach(() => {
    writeText.mockClear()
    vi.stubGlobal('navigator', Object.assign(Object.create(window.navigator), { clipboard: { writeText } }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('starts with only those due by today ticked, says when later money is added and shows what is left in the bank', async () => {
    const server = open(choosing, { 'POST /payouts': { body: paying } })
    const sum = await screen.findByRole('region', { name: '這次要付的' })
    expect(sum).toHaveTextContent('選了 1 位，共')
    expect(sum).toHaveTextContent(/付完帳上約剩 NT\$.158,000/)
    expect(sum).not.toHaveTextContent('還沒到付款日')
    fireEvent.click(screen.getByRole('button', { name: '全選：這週到期' }))
    expect(sum).toHaveTextContent('選了 2 位，共')
    expect(sum).toHaveTextContent(/其中 NT\$.50,000 還沒到付款日/)
    expect(sum).toHaveTextContent(/付完帳上約剩 NT\$.108,000/)
    fireEvent.click(screen.getByRole('checkbox', { name: /陳師傅/ }))
    expect(sum).toHaveTextContent('選了 1 位，共')
    fireEvent.click(screen.getByRole('button', { name: '開始付這 1 位' }))
    expect(await screen.findByRole('button', { name: /轉好了：阿明/ })).toBeInTheDocument()
    expect(server.sent('POST', '/payouts')[0].body).toEqual({
      expenses: [
        { id: 1, amount: 30000 },
        { id: 2, amount: 12000 },
      ],
    })
  })

  it('lists who is due first and folds the rest with a count, unless someone in it is already chosen', async () => {
    const later = payeeOf('阿國', [payableOf(4, '阿國', 8000)])
    const claim = { id: 7, caseId: 4, caseName: '陳宅', crewAssignmentId: 2, trade: '木作', payee: '阿國', amount: 18000, person: 'name:阿國', personName: '阿國' }
    const fold = (name: string) => screen.getByRole('region', { name }).querySelector('details')
    const { page } = open({ ...choosing, payees: [...payees, later], pendingClaims: [claim] })
    await screen.findByRole('checkbox', { name: /^阿明/ })
    expect(fold('這週到期')).not.toHaveAttribute('open')
    expect(fold('這週到期')).toHaveTextContent(/這週到期1 位・NT\$.50,000/)
    expect(fold('還沒到付款日')).not.toHaveAttribute('open')
    expect(fold('還沒到付款日')).toHaveTextContent(/1 位・NT\$.8,000/)
    expect(screen.getAllByRole('region').map((region) => region.getAttribute('aria-label')).filter((name) => name !== '這次要付的')).toEqual(['該付了', '師傅請款，還沒核對', '這週到期', '還沒到付款日'])
    page.unmount()

    const again = open(paying).page
    fireEvent.click(await screen.findByRole('button', { name: '改名單' }))
    expect(fold('這週到期')).toHaveAttribute('open')
    again.unmount()

    open({ ...choosing, payees: [payees[1], later] })
    await screen.findByRole('checkbox', { name: /^陳師傅/ })
    expect(fold('這週到期')).toHaveAttribute('open')
    expect(fold('還沒到付款日')).not.toHaveAttribute('open')
  })

  it('lets one case of a person wait', async () => {
    open(choosing)
    fireEvent.click(await screen.findByRole('button', { name: '看每一筆：阿明' }))
    fireEvent.click(screen.getByRole('checkbox', { name: /林宅/ }))
    expect(screen.getByRole('region', { name: '這次要付的' })).toHaveTextContent(/選了 1 位，共NT\$.30,000/)
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /^阿明/ }).indeterminate).toBe(true)
  })

  it('warns when the bank does not have enough', async () => {
    open({ ...choosing, cashNow: 30000 })
    expect(await screen.findByRole('region', { name: '這次要付的' })).toHaveTextContent(/帳上約 NT\$.30,000，還差 NT\$.12,000/)
  })

  it('reminds of withholding before a payment of NT$20,000 or more without an invoice', async () => {
    const hint = /沒開發票、一次付 2 萬以上，可能要先扣所得稅或補充保險費，付款前先問記帳士/
    const [split, below, invoiced] = [[12000, 8000], [12000, 7999], [12000, 8000]].map((amounts, at) => amounts.map((amount, i) => payableOf(10 * at + i, '阿明', amount, '2026-12-23', { mayWithhold: at < 2 || i > 0 })))
    for (const [items, shown] of [[split, true], [below, false], [invoiced, false]] as const) {
      const { unmount } = open(boardOf({ payouts: [payoutOf(11, '阿明', items)] })).page
      expect(await screen.findByRole('button', { name: /轉好了：阿明/ })).toBeInTheDocument()
      expect(screen.queryByText(hint) !== null).toBe(shown)
      unmount()
    }
  })

  it('states the combined amount of payments on one day without claiming that it must be withheld', async () => {
    const small = payableOf(1, '阿明', 12000, '2099-12-23', { mayWithhold: true, sameDay: { payOn: '2099-12-23', count: 2, total: 21000 } })
    open(boardOf({ payouts: [payoutOf(11, '阿明', [small])] }))
    const hint = await screen.findByText(/給阿明、沒開發票的合計/)
    expect(hint).toHaveTextContent(/合計 NT\$.21,000（2 筆），每筆都不到 2 萬。扣繳和補充保險費看每次給付的金額，不是看一天的合計/)
    expect(screen.queryByText(/一次付 2 萬以上/)).toBeNull()
  })

  it('warns before paying people merged by name only, and says so in the combined amount of a day', async () => {
    const sameDay = { payOn: '2099-12-23', count: 2, total: 21000, nameOnly: true }
    const items = [payableOf(1, '陳師傅', 12000, '2026-12-23', { mayWithhold: true, sameDay }), payableOf(2, '陳師傅', 3000, '2026-12-23', { caseId: 2, caseName: '林宅' })]
    const { page } = open(boardOf({ payees: [payeeOf('陳師傅', items, { contactId: undefined, nameOnly: true })] }))
    expect(await screen.findByText('不在通訊錄，只看名字算成同一位。不是同一位就點開分次付。')).toBeInTheDocument()
    page.unmount()
    open(boardOf({ payouts: [payoutOf(12, '陳師傅', items, { contactId: undefined, nameOnly: true })] }))
    const card = await screen.findByRole('region', { name: '付給陳師傅' })
    expect(card).toHaveTextContent('陳師傅不在通訊錄，這 2 筆只看名字算成同一位。不是同一位就先別轉')
    expect(card).toHaveTextContent('（2 筆，只看名字算成同一位）')
  })

  it('does not store one account for two people of the same name', async () => {
    open(boardOf({ payouts: [payoutOf(12, '陳師傅', chenItems, { contactId: undefined, namesakes: true })] }))
    const card = await screen.findByRole('region', { name: '付給陳師傅' })
    expect(card).toHaveTextContent('不只一位叫陳師傅')
    expect(within(card).queryByRole('textbox')).toBeNull()
    expect(within(card).getByRole('button', { name: /金額/ })).toBeInTheDocument()
  })

  it('keeps claims that are not checked yet out of the choice and links to them', async () => {
    open({ ...choosing, pendingClaims: [{ id: 7, caseId: 4, caseName: '陳宅', crewAssignmentId: 2, trade: '木作', payee: '阿國', amount: 18000, person: 'name:阿國', personName: '阿國' }] })
    const claims = await screen.findByRole('region', { name: '師傅請款，還沒核對' })
    expect(within(claims).getByRole('link')).toHaveAttribute('href', '/cases/4?tab=expenses#crew-claims')
    expect(within(claims).queryByRole('checkbox')).toBeNull()
  })

  it('puts the claims of one person in one row that opens to its parts, and says which case is archived', async () => {
    const claim = { crewAssignmentId: 2, trade: '木作', payee: '阿國' }
    open({
      ...choosing,
      pendingClaims: [
        { ...claim, id: 7, caseId: 4, caseName: '陳宅', amount: 18000, person: 'crew:3', personName: '陳國' },
        { ...claim, id: 8, caseId: 5, caseName: '李宅', caseArchived: true, amount: 2000, person: 'crew:3', personName: '陳國' },
        { ...claim, id: 9, caseId: 5, caseName: '李宅', caseArchived: true, amount: 500, person: 'name:阿國@0922', personName: '阿國' },
      ],
    })
    const claims = await screen.findByRole('region', { name: '師傅請款，還沒核對' })
    expect(within(claims).getAllByRole('link').map((link) => link.textContent)).toEqual([expect.stringContaining('李宅（已封存）・木作')])
    const row = within(claims).getByRole('button', { name: /^陳國.*2 筆.*20,000.*看每一筆/ })
    expect(row).toHaveTextContent('2 案（1 案已封存）・2 筆')
    fireEvent.click(row)
    expect(within(claims).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/cases/4?tab=expenses#crew-claims', '/cases/5?tab=expenses#crew-claims', '/cases/5?tab=expenses#crew-claims'])
  })

  it('marks an archived case on the payee and on its parts', async () => {
    open(boardOf({ payees: [payeeOf('阿明', [mingItems[0], { ...mingItems[1], caseId: 2, caseArchived: true }])] }))
    expect(await screen.findByText('2 案（1 案已封存）・水電・2 筆')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '看每一筆：阿明' }))
    expect(screen.getByRole('checkbox', { name: /林宅（已封存）/ })).toBeInTheDocument()
  })

  it('copies the code, the account and the amount as the bank app wants them', async () => {
    open(paying)
    fireEvent.click(await screen.findByRole('button', { name: '銀行代碼 822 中國信託 複製' }))
    fireEvent.click(screen.getByRole('button', { name: '帳號 9015 4012 3456 複製' }))
    fireEvent.click(screen.getByRole('button', { name: /^金額 NT\$.42,000/ }))
    await waitFor(() => expect(writeText.mock.calls).toEqual([['822'], ['901540123456'], ['42000']]))
    expect(await screen.findByText('已複製金額')).toBeInTheDocument()
  })

  it('records one person per tap, and a double tap does not reach the next one', async () => {
    const server = open(paying, { 'POST /payouts/11/paid': { body: halfPaid }, 'POST /payouts/12/paid': { body: allPaid } })
    fireEvent.click(await paidButton('轉好了：阿明 NT$ 42,000'))
    const next = await paidButton('轉好了：陳師傅 NT$ 50,000')
    expect(next).toBeDisabled()
    fireEvent.click(next)
    expect(server.sent('POST', '/payouts/12/paid')).toHaveLength(0)
    await waitFor(() => expect(next).toBeEnabled())
    expect(server.sent('POST', '/payouts/11/paid').map(({ body }) => body)).toEqual([{ paidOn: '', byCash: false }])
    expect(screen.getByText(/✓ 阿明 NT\$.42,000 記好了/)).toBeInTheDocument()
  })

  it('continues where it was after coming back and undoes one person', async () => {
    const server = open(halfPaid, { 'POST /payouts/11/undo': { body: paying } })
    expect(await screen.findByText('第 2 位，共 2 位')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '復原付款：阿明' }))
    expect(await screen.findByText('第 1 位，共 2 位')).toBeInTheDocument()
    expect(server.sent('POST', '/payouts/11/undo')).toHaveLength(1)
  })

  it('reads the round again when the phone comes back from the bank app', async () => {
    const answers = { 'GET /payouts': { body: paying } }
    open(paying, answers)
    await screen.findByText('第 1 位，共 2 位')
    answers['GET /payouts'].body = halfPaid
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(await screen.findByText('第 2 位，共 2 位')).toBeInTheDocument()
  })

  it('pays in cash without an account', async () => {
    const server = open(halfPaid, { 'POST /payouts/12/paid': { body: allPaid } })
    expect(await screen.findByRole('form', { name: '陳師傅的匯款帳號' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '現金' }))
    expect(screen.queryByRole('form')).toBeNull()
    fireEvent.click(await paidButton('付好了：陳師傅 NT$ 50,000'))
    expect(await screen.findByText('✓ 2 位付好了，共')).toBeInTheDocument()
    expect(server.sent('POST', '/payouts/12/paid')[0].body).toEqual({ paidOn: '', byCash: true })
  })

  it('adds the missing account on the spot, with a contact for someone not in the book', async () => {
    const answers = {
      'GET /payouts': { body: halfPaid },
      'POST /crew-contacts': { body: { id: 5 } },
      'PUT /crew-contacts/5/bank-account': { body: account },
    }
    const server = open(halfPaid, answers)
    const form = await screen.findByRole('form', { name: '陳師傅的匯款帳號' })
    fireEvent.click(within(form).getByRole('button', { name: '存帳號' }))
    expect(await within(form).findByText('請填銀行，或 3 位數的銀行代碼')).toBeInTheDocument()
    fireEvent.click(within(form).getByRole('button', { name: '822 中國信託' }))
    fireEvent.change(within(form).getByLabelText(/帳號/), { target: { value: '9015-4012-3456' } })
    answers['GET /payouts'].body = { ...halfPaid, payouts: [mingPaid, { ...chen, contactId: 5, bankAccount: account }] }
    fireEvent.click(within(form).getByRole('button', { name: '存帳號' }))
    expect(await screen.findByRole('button', { name: '帳號 9015 4012 3456 複製' })).toBeInTheDocument()
    expect(server.sent('POST', '/crew-contacts')[0].body).toMatchObject({ name: '陳師傅', trades: ['水電'] })
    expect(server.sent('PUT', '/crew-contacts/5/bank-account')[0].body).toEqual({ ...account, holder: '' })
  })

  it('says so instead of recording when an expense changed meanwhile, then takes the new amount', async () => {
    const changed = { ...ming, items: [mingItems[0]], changed: true }
    const answers = {
      'GET /payouts': { body: paying },
      'POST /payouts/11/paid': { status: 409, body: { error: 'wrong_state', message: '款項剛改過' } },
      'POST /payouts/11/refresh': { body: boardOf({ payouts: [{ ...changed, changed: false, total: 30000 }, chen] }) },
    }
    const server = open(paying, answers)
    const pay = await paidButton('轉好了：阿明 NT$ 42,000')
    answers['GET /payouts'].body = boardOf({ payouts: [changed, chen] })
    fireEvent.click(pay)
    fireEvent.click(await screen.findByRole('button', { name: /改成 NT\$.30,000/ }))
    expect(await paidButton('轉好了：阿明 NT$ 30,000')).toBeInTheDocument()
    expect(server.sent('POST', '/payouts/11/refresh')).toHaveLength(1)
  })

  it('tells one person at a time by LINE and then ends the round', async () => {
    const told = boardOf({ payouts: [{ ...mingPaid, toldAt: '2026-12-25T03:00:00Z' }, chenPaid] })
    const server = open(allPaid, { 'POST /payouts/11/told': { body: told }, 'POST /payouts/finish': { body: boardOf() } })
    const link = await screen.findByRole('link', { name: /傳給阿明：付款通知/ })
    expect(new URL(link.getAttribute('href') ?? '').searchParams.get('text')).toContain('共 NT$ 42,000')
    fireEvent.click(link)
    expect(await screen.findByRole('link', { name: /傳給陳師傅：付款通知/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '先跳過陳師傅' }))
    expect(screen.getByText('還有 1 位沒通知，跳過的師傅會列在「今天收尾」。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    await waitFor(() => expect(server.sent('POST', '/payouts/finish')[0]?.body).toEqual({ ids: [11, 12], noNotice: false }))
  })

  it('remembers that nobody needs a notice when the round is ended without one', async () => {
    const server = open(allPaid, { 'POST /payouts/finish': { body: boardOf() } })
    fireEvent.click(await screen.findByRole('button', { name: '不通知了，結束這次付款' }))
    await waitFor(() => expect(server.sent('POST', '/payouts/finish')[0]?.body).toEqual({ ids: [11, 12], noNotice: true }))
  })

  it('leaves no account, name or amount in the browser', async () => {
    const stored = vi.spyOn(Storage.prototype, 'setItem')
    open(paying, { 'POST /payouts/11/paid': { body: halfPaid } })
    fireEvent.click(await paidButton('轉好了：阿明 NT$ 42,000'))
    await screen.findByText('第 2 位，共 2 位')
    expect(stored).not.toHaveBeenCalled()
  })
})
