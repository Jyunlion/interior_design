import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewClaim, CrewPayStage } from '../../api/types.ts'
import { MemoryRouter } from 'react-router'
import { todayInTaipei } from '../../lib/format.ts'
import CaseCrewClaims from './CaseCrewClaims.tsx'

const pending: CrewClaim = {
  id: 4,
  caseId: 7,
  crewAssignmentId: 9,
  trade: '水電',
  crewName: '阿明',
  amount: 36000,
  description: '全室配管第一期',
  claimant: '阿明',
  status: 'pending',
  returnReason: '',
  expenseId: null,
  expensePaid: false,
  createdAt: '2026-12-13T02:00:00Z',
  resolvedAt: null,
  photoIds: [5],
  resubmitted: false,
  resubmittedFrom: null,
}

const paid: CrewClaim = { ...pending, id: 3, amount: 5000, status: 'recorded', expenseId: 11, expensePaid: true, photoIds: [] }

const returned: CrewClaim = { ...pending, id: 2, amount: 36000, status: 'returned', returnReason: '請扣掉材料', resubmitted: true, photoIds: [] }

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

function stubApi() {
  const calls: { url: string; body?: string }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const body = init?.body ? String(init.body) : undefined
      calls.push({ url, body })
      if (url.endsWith('/crew-claims/4/record')) {
        return json({ ...pending, status: 'recorded', expenseId: 12 })
      }
      if (url.endsWith('/crew-claims/4/return')) {
        return json({ ...pending, status: 'returned', returnReason: JSON.parse(body ?? '{}').reason })
      }
      if (url.endsWith('/schedule/9/link')) {
        return json({ token: 'crewtoken' })
      }
      return json([{ ...pending, resubmittedFrom: 2 }, paid, returned])
    }),
  )
  return calls
}

describe('CaseCrewClaims', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('renders nothing without claims', async () => {
    const fetchMock = vi.fn(() => json([]))
    vi.stubGlobal('fetch', fetchMock)
    const { container } = render(<CaseCrewClaims caseId={7} />)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('records a claim as an expense with an adjusted amount and offers a LINE note', async () => {
    const calls = stubApi()
    render(<CaseCrewClaims caseId={7} />)
    expect(await screen.findByText('（1 筆待核對）')).toBeInTheDocument()
    expect(screen.getByText('已付款')).toBeInTheDocument()
    expect(screen.getByText(/\d+\/\d+ \d{2}:\d{2} 修改後重送$/)).toBeInTheDocument()
    expect(screen.getByText('師傅已修改後重送')).toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: '記成支出' }))
    expect(screen.getByLabelText('付給誰')).toHaveValue('阿明')
    expect(screen.getByLabelText('備註')).toHaveValue('全室配管第一期')
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '35,000' } })
    fireEvent.change(screen.getByLabelText(/預計付款日/), { target: { value: '2026-01-01' } })
    fireEvent.submit(screen.getByRole('form', { name: '記成支出' }))
    expect(await screen.findByText('預計付款日不能早於支出日期')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/預計付款日/), { target: { value: '2999-12-31' } })
    fireEvent.click(screen.getByRole('button', { name: '確定記成支出' }))

    expect(await screen.findByText('傳 LINE 告訴師傅')).toBeInTheDocument()
    const record = calls.find((call) => call.url.endsWith('/crew-claims/4/record'))
    expect(JSON.parse(record?.body ?? '{}')).toEqual({ amount: 35000, spentOn: todayInTaipei(), payee: '阿明', note: '全室配管第一期', paid: false, paidOn: '', expectedPayOn: '2999-12-31', adjustReason: '' })
  })

  it('records and marks a claim paid in one step', async () => {
    const calls = stubApi()
    render(<CaseCrewClaims caseId={7} />)
    fireEvent.click(await screen.findByRole('button', { name: '記成支出' }))
    expect(screen.queryByLabelText(/^付款日/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('已付款（已經匯給師傅）'))
    const paidOn = screen.getByLabelText(/^付款日/)
    expect(paidOn).toHaveValue(todayInTaipei())
    expect(paidOn).toHaveAttribute('max', todayInTaipei())
    expect(screen.getByText('會記成「水電」已付款支出。')).toBeInTheDocument()
    fireEvent.change(paidOn, { target: { value: '2999-01-01' } })
    fireEvent.submit(screen.getByRole('form', { name: '記成支出' }))
    expect(await screen.findByText('付款日不能晚於今天')).toBeInTheDocument()
    expect(calls.some((call) => call.url.endsWith('/crew-claims/4/record'))).toBe(false)

    fireEvent.change(paidOn, { target: { value: '2026-12-01' } })
    fireEvent.click(screen.getByRole('button', { name: '確定記成支出' }))
    expect(await screen.findByText('傳 LINE 告訴師傅')).toBeInTheDocument()
    const record = calls.find((call) => call.url.endsWith('/crew-claims/4/record'))
    expect(JSON.parse(record?.body ?? '{}')).toEqual({ amount: 36000, spentOn: todayInTaipei(), payee: '阿明', note: '全室配管第一期', paid: true, paidOn: '2026-12-01', expectedPayOn: '', adjustReason: '' })
  })

  it('puts the opened claim in the bottom bar and leaves nothing else to press', async () => {
    const second = { ...pending, id: 5, trade: '木作', crewName: '阿土', claimant: '阿土', amount: 20000 }
    vi.stubGlobal('fetch', vi.fn(() => json([pending, second])))
    const { container } = render(<CaseCrewClaims caseId={7} />)
    fireEvent.click((await screen.findAllByRole('button', { name: '記成支出' }))[0])
    const bar = container.querySelector<HTMLElement>('.action-bar--alone')!
    expect(within(bar).getByRole('button', { name: '確定記成支出' })).toBeVisible()
    expect(bar).toHaveTextContent('水電・阿明 NT$ 36,000')
    expect(screen.queryByRole('button', { name: '記成支出' })).toBeNull()
    fireEvent.click(within(bar).getByRole('button', { name: '取消' }))
    expect(container.querySelector('.action-bar')).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: '退回' })[1])
    expect(container.querySelector('.action-bar--alone')).toHaveTextContent('退回 木作・阿土 NT$ 20,000')
    expect(container.querySelectorAll('.action-bar')).toHaveLength(1)
  })

  it('needs a reason to return a claim', async () => {
    const calls = stubApi()
    render(<CaseCrewClaims caseId={7} />)
    fireEvent.click(await screen.findByRole('button', { name: '退回' }))
    fireEvent.click(screen.getByRole('button', { name: '確定退回' }))
    expect(await screen.findByText('請寫退回原因，師傅會在連結看到')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('退回原因（師傅會在連結看到）'), { target: { value: '材料已含在第一期' } })
    fireEvent.click(screen.getByRole('button', { name: '確定退回' }))
    expect(await screen.findByText('傳 LINE 告訴師傅')).toBeInTheDocument()
    const returned = calls.find((call) => call.url.endsWith('/crew-claims/4/return'))
    expect(JSON.parse(returned?.body ?? '{}')).toEqual({ reason: '材料已含在第一期' })
  })
  it('stops counting a claim as waiting once it is returned', async () => {
    stubApi()
    render(<CaseCrewClaims caseId={7} />)
    expect(await screen.findByText('（1 筆待核對）')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '退回' }))
    fireEvent.change(screen.getByLabelText('退回原因（師傅會在連結看到）'), { target: { value: '材料已含在第一期' } })
    fireEvent.click(screen.getByRole('button', { name: '確定退回' }))
    expect(await screen.findByText('傳 LINE 告訴師傅')).toBeInTheDocument()
    expect(screen.queryByText('（1 筆待核對）')).not.toBeInTheDocument()
  })

  it('refreshes the case right after recording, before 完成', async () => {
    stubApi()
    const changed = vi.fn()
    render(<CaseCrewClaims caseId={7} onChanged={changed} />)
    fireEvent.click(await screen.findByRole('button', { name: '記成支出' }))
    fireEvent.submit(screen.getByRole('form', { name: '記成支出' }))
    expect(await screen.findByText('傳 LINE 告訴師傅')).toBeInTheDocument()
    expect(changed).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: '完成' })).toBeInTheDocument()
  })

  function showOne(claim: CrewClaim, record: () => Promise<Response> = () => json({ ...claim, status: 'recorded', expenseId: 12, expenseAmount: 158000 })) {
    const bodies: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/record')) {
          bodies.push(String(init?.body))
          return record()
        }
        return json(url.endsWith('/link') ? { token: 'crewtoken' } : [claim])
      }),
    )
    render(
      <MemoryRouter>
        <CaseCrewClaims caseId={7} />
      </MemoryRouter>,
    )
    return bodies
  }

  const tooMuch: CrewClaim = { ...pending, amount: 160000, pay: { agreed: 158000, dayRate: null, workerDays: 0, charged: 160000, recorded: 0, paid: 0, elsewhere: 0 } }

  it('shows the agreed amount and the excess, and asks which amount to record', async () => {
    const bodies = showOne(tooMuch)
    const check = await screen.findByRole('group', { name: '和議定工錢核對' })
    expect(check).toHaveTextContent('議定工錢158,00000158,000這筆之前還可請 NT$ 158,000')
    expect(check).toHaveTextContent('這筆超過 NT$ 2,000')

    fireEvent.click(screen.getByRole('button', { name: '記成支出' }))
    expect(screen.getByLabelText('金額（NT$）')).toHaveValue('')
    fireEvent.submit(screen.getByRole('form', { name: '記成支出' }))
    expect(await screen.findByText('這筆超過議定的工錢，請先選要記多少')).toBeInTheDocument()
    expect(bodies).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: /照師傅請的記/ }))
    expect(screen.getByText('會記成「水電」未付款支出，比議定多 NT$ 2,000。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /照議定的記/ }))
    expect(screen.getByLabelText('金額（NT$）')).toHaveValue('158000')
    expect(screen.getByText('會記成「水電」未付款支出。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '確定記成支出' }))
    expect(await screen.findByText('傳 LINE 告訴師傅')).toBeInTheDocument()
    expect(JSON.parse(bodies[0]).amount).toBe(158000)
    expect(screen.getByText('記成支出 NT$ 158,000')).toBeInTheDocument()
  })

  it('says which pay stage the claim belongs to', async () => {
    const stages = [{ at: 'entry' as const, percent: 30, amount: 47400 }, { at: 'finish' as const, percent: 70, amount: 110600 }]
    showOne({ ...tooMuch, amount: 110600, pay: { ...tooMuch.pay!, charged: 158000, recorded: 47400, paid: 47400, stages } })
    expect(await screen.findByRole('group', { name: '和議定工錢核對' })).toHaveTextContent('這筆是完工 70%（NT$ 110,600）')
  })

  it('subtracts what was already charged and mentions pay recorded elsewhere', async () => {
    showOne({ ...tooMuch, amount: 60000, pay: { agreed: 158000, dayRate: null, workerDays: 0, charged: 170000, recorded: 90000, paid: 90000, elsewhere: 5000 } })
    const check = await screen.findByRole('group', { name: '和議定工錢核對' })
    expect(check).toHaveTextContent('議定工錢158,00090,00090,00068,000')
    expect(check).toHaveTextContent('這筆之前還可請 NT$ 48,000，已扣掉先前待核對的 NT$ 20,000')
    expect(check).toHaveTextContent('這筆超過 NT$ 12,000')
    expect(check).toHaveTextContent('支出裡另外記過阿明的水電 NT$ 5,000，沒算在上面，請一起核對。')
  })

  it('counts pay recorded for this visit outside the claims', async () => {
    const stages: CrewPayStage[] = [{ at: 'entry', percent: 30, amount: 47400 }, { at: 'finish', percent: 70, amount: 110600 }]
    showOne({ ...tooMuch, amount: 60000, pay: { agreed: 158000, dayRate: null, workerDays: 0, charged: 102400, direct: 5000, recorded: 47400, paid: 47400, elsewhere: 0, stages } })
    const check = await screen.findByRole('group', { name: '和議定工錢核對' })
    expect(check).toHaveTextContent('合計158,00047,40047,400110,600')
    expect(check).toHaveTextContent('支出裡另外記的阿明的水電 NT$ 5,000 已算在已記帳裡。')
    expect(check).toHaveTextContent('這筆是完工 70% 的一部分（NT$ 60,000）')
    expect(check).not.toHaveTextContent('沒算在上面')
    expect(check).not.toHaveTextContent('先前待核對')
  })

  it('explains the prefilled amount of a claim after less was recorded', async () => {
    const stages: CrewPayStage[] = [{ at: 'entry', percent: 30, amount: 30503 }, { at: 'finish', percent: 70, amount: 71172 }]
    showOne({ ...pending, amount: 76675, pay: { agreed: 101675, dayRate: null, workerDays: 0, charged: 101675, recorded: 25000, paid: 0, elsewhere: 0, stages } })
    const check = await screen.findByRole('group', { name: '和議定工錢核對' })
    expect(check).toHaveTextContent('這筆是進場 30% 還差的（NT$ 5,503）＋完工 70%（NT$ 71,172）')
    expect(within(check).getByRole('row', { name: '合計 101,675 25,000 0 101,675' })).toBeInTheDocument()
  })

  it('asks why only when less than asked is recorded, and sends the reason', async () => {
    const bodies = showOne({ ...pending, amount: 30503 })
    fireEvent.click(await screen.findByRole('button', { name: '記成支出' }))
    const reason = /^為什麼少記（選填）/
    expect(screen.queryByLabelText(reason)).toBeNull()
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '25000' } })
    fireEvent.click(screen.getByRole('button', { name: '這期先付一部分' }))
    expect(screen.getByLabelText(reason)).toHaveValue('這期先付一部分')
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '30503' } })
    expect(screen.queryByLabelText(reason)).toBeNull()
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '25000' } })
    fireEvent.click(screen.getByRole('button', { name: '確定記成支出' }))
    await vi.waitFor(() => expect(bodies.map((body) => JSON.parse(body))).toEqual([expect.objectContaining({ amount: 25000, adjustReason: '這期先付一部分' })]))
  })

  it('says when no pay was agreed and still records', async () => {
    const bodies = showOne({ ...pending, pay: { agreed: null, dayRate: null, workerDays: 0, charged: 36000, recorded: 0, paid: 0, elsewhere: 0 } })
    expect(await screen.findByText('還沒議定工錢，沒有金額可以核對。')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '補上議定工錢' })).toHaveAttribute('href', '/cases/7?tab=schedule#schedule-9')
    fireEvent.click(screen.getByRole('button', { name: '記成支出' }))
    fireEvent.click(screen.getByRole('button', { name: '確定記成支出' }))
    await vi.waitFor(() => expect(bodies).toHaveLength(1))
  })

  it('tells the designer when the crew withdrew the claim meanwhile', async () => {
    showOne(tooMuch, () => Promise.resolve(new Response(JSON.stringify({ error: 'wrong_state', message: '師傅剛撤回或修改了這筆請款，請看最新的請款' }), { status: 409, headers: { 'Content-Type': 'application/json' } })))
    fireEvent.click(await screen.findByRole('button', { name: '記成支出' }))
    fireEvent.click(screen.getByRole('button', { name: /照師傅請的記/ }))
    fireEvent.click(screen.getByRole('button', { name: '確定記成支出' }))
    expect(await screen.findByText('師傅剛撤回或修改了這筆請款，請看最新的請款')).toBeInTheDocument()
  })

  it('keeps withdrawn claims readable among the handled ones', async () => {
    showOne({ ...pending, status: 'withdrawn', resolvedAt: '2026-12-13T03:00:00Z' })
    expect(await screen.findByText('已撤回')).toBeInTheDocument()
    expect(screen.getByText(/^師傅 .*撤回$/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '記成支出' })).not.toBeInTheDocument()
  })
})
