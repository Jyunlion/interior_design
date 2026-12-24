import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Case, Selection } from '../../api/types.ts'
import { heldServer } from '../../test/heldServer.ts'
import { settleEffects } from '../../test/settle.ts'
import { forgetIssuesInvoices } from '../../lib/receiptNo.ts'
import { completeStudio } from '../../test/studio.ts'
import CrewPayQuickEdit from '../CrewPayQuickEdit.tsx'
import CaseMaterialOrders from './CaseMaterialOrders.tsx'
import ExpensesTab from './ExpensesTab.tsx'
import FinishChangeNotice from './FinishChangeNotice.tsx'
import PaymentsTab from './PaymentsTab.tsx'
import ScheduleTab from './ScheduleTab.tsx'
import SelectionsTab from './SelectionsTab.tsx'
import SiteLogsTab from './SiteLogsTab.tsx'

const caseData = { id: 7, name: '王宅', clientName: '王小姐', finishOn: '2027-01-20', summary: { contractTotal: 100000, paidTotal: 0 } } as Case
const noPayments = { milestones: [], suggested: [{ name: '簽約', amount: 100000 }], designFees: [], advances: [], unbilledAdvances: [], splitBase: { basis: 'contract', total: 100000 } }
const quotesKey = 'GET /cases/7/quotes'

function show(tab: ReactElement) {
  return render(tab, { wrapper: MemoryRouter })
}

beforeEach(() => {
  localStorage.clear()
  forgetIssuesInvoices()
})
afterEach(() => vi.unstubAllGlobals())

describe('payment requests on a slow network', () => {
  const ready = { id: 11, caseId: 7, position: 1, name: '開工款', amount: 30000, requestedAt: null, paidAt: null, paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [], kind: 'milestone', trigger: { kind: 'quote_confirmed', ready: true, metOn: '2026-12-01' } }

  function serve(studio: object) {
    return heldServer({
      'POST /payments/11/request': { body: { ...ready, status: 'requested', requestedAt: '2026-12-20T00:00:00Z', shareToken: 'tok' } },
      'GET /cases/7/payments': { body: { ...noPayments, milestones: [ready] } },
      'GET /cases/7/': { body: [] },
      'GET /studio': { body: { ...completeStudio, ...studio } },
    })
  }

  it('waits for the studio profile and then still warns that the client cannot see where to pay', async () => {
    const server = serve({ bankAccount: '', bankName: '' })
    const release = server.hold('GET /studio')
    show(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: /^請款這期/ }))
    expect((await screen.findAllByText('處理中…'))[0]).toBeVisible()
    release()
    expect(await screen.findByRole('button', { name: '先不填，照樣傳' })).toBeVisible()
    expect(server.sent('POST', '/payments/11/request')).toHaveLength(0)
  })

  it('says so when the studio profile fails, and requests once it is checked', async () => {
    const server = serve({})
    const recover = server.fail('GET /studio')
    show(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: /^請款這期/ }))
    expect(await screen.findByText(/工作室資料沒載入/)).toBeVisible()
    expect(server.sent('POST', '/payments/11/request')).toHaveLength(0)
    recover()
    fireEvent.click(screen.getByRole('button', { name: '再試一次' }))
    await waitFor(() => expect(server.sent('POST', '/payments/11/request')).toHaveLength(1))
  })
})

describe('installment presets on a slow network', () => {
  function serve(terms = '') {
    return heldServer({
      'PUT /cases/7/payments': { body: noPayments },
      'GET /cases/7/payments': { body: noPayments },
      [quotesKey]: { body: [{ id: 1, version: 1, status: 'confirmed', terms, items: [{ trade: '拆除', amount: 40000 }, { trade: '廚具', amount: 60000 }] }] },
      'GET /cases/7/': { body: [] },
      'GET /studio': { body: completeStudio },
    })
  }

  async function namesAfterPreset(hold: boolean): Promise<string[]> {
    const server = serve()
    const release = hold ? server.hold(quotesKey) : () => undefined
    const view = show(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    const presets = within(await screen.findByRole('group', { name: '常用分期' }))
    if (!hold) {
      await settleEffects()
    }
    fireEvent.click(presets.getAllByRole('button').at(-1) as HTMLElement)
    if (hold) {
      expect(await presets.findByText('處理中…')).toBeVisible()
      release()
    }
    await screen.findByText(/期別名稱可以在下面/)
    const names = screen.getAllByLabelText(/^第 \d+ 期名稱$/).map((input) => (input as HTMLInputElement).value)
    view.unmount()
    return names
  }

  it('names the installments after the quoted trades however late the quote arrives', async () => {
    const onTime = await namesAfterPreset(false)
    expect(await namesAfterPreset(true)).toEqual(onTime)
  })

  it('does not save past a mismatch with the quoted terms that only just showed up', async () => {
    const server = serve('付款：簽約 30%、完工 70%')
    const release = server.hold(quotesKey)
    show(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: '儲存節點' }))
    await screen.findByRole('button', { name: '處理中…' })
    release()
    expect(await screen.findByText(/分期和報價備註寫的不一樣/)).toBeVisible()
    expect(server.sent('PUT', '/cases/7/payments')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: '儲存節點' }))
    await waitFor(() => expect(server.sent('PUT', '/cases/7/payments')).toHaveLength(1))
  })
})

describe('scheduling a crew on a slow network', () => {
  it('still gives the crew the photo list and work standards of the trade', async () => {
    const server = heldServer({
      'POST /cases/7/schedule': { status: 201, body: { id: 1, trade: '水電', crewName: '', photoItems: [] } },
      'GET /photo-lists': { body: [{ trade: '水電', names: ['配管全景'] }] },
      'GET /work-standards': { body: [{ trade: '水電', lines: ['插座離地 30 公分'] }] },
      'GET /cases/7/crew-last-pay': { body: {} },
      'GET /cases/7/appointments': { body: { appointments: [], notes: [] } },
      'GET /cases/7/': { body: [] },
      'GET /crew': { body: [] },
      'GET /schedule': { body: [] },
    })
    const release = server.hold('GET /photo-lists')
    show(<ScheduleTab caseData={caseData} />)
    fireEvent.click(await screen.findByRole('button', { name: '排工班' }))
    fireEvent.change(await screen.findByLabelText('工種'), { target: { value: '水電' } })
    const add = screen.getByRole('button', { name: '加入排程' })
    fireEvent.click(add)
    expect(await screen.findByRole('button', { name: '處理中…' })).toBeDisabled()
    const posts = () => server.sent('POST', '/cases/7/schedule')
    expect(posts()).toHaveLength(0)
    release()
    await waitFor(() => expect(posts()).toHaveLength(1))
    expect(posts()[0].body).toMatchObject({ photoList: ['配管全景'] })
  })
})

describe('a crew that is already booked that day', () => {
  const booked = { id: 9, caseId: 8, caseName: '林宅', trade: '水電', crewName: '阿明', startsOn: '2026-12-01', endsOn: '2099-12-31' }

  function serve(lastPay: object = {}, visits: object[] = [booked]) {
    return heldServer({
      'POST /cases/7/schedule': { status: 201, body: { id: 1, trade: '水電', crewName: '阿明', photoItems: [] } },
      'GET /photo-lists': { body: [] },
      'GET /work-standards': { body: [] },
      'GET /cases/7/crew-last-pay': { body: lastPay },
      'GET /cases/7/appointments': { body: { appointments: [], notes: [] } },
      'GET /cases/7/': { body: [] },
      'GET /crew': { body: [] },
      'GET /schedule': { body: visits },
    })
  }

  async function addCrew() {
    fireEvent.click(await screen.findByRole('button', { name: '排工班' }))
    fireEvent.change(await screen.findByLabelText('工種'), { target: { value: '水電' } })
    fireEvent.change(screen.getByLabelText('師傅'), { target: { value: '阿明' } })
    fireEvent.click(screen.getByRole('button', { name: '加入排程' }))
  }

  const posts = (server: ReturnType<typeof serve>) => server.sent('POST', '/cases/7/schedule')

  it('is not saved past a clash that only just showed up; a second press saves it', async () => {
    const server = serve()
    show(<ScheduleTab caseData={caseData} />)
    await addCrew()
    expect(await screen.findByText(/剛查到撞期/)).toBeVisible()
    expect(posts(server)).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: '加入排程' }))
    await waitFor(() => expect(posts(server)).toHaveLength(1))
  })

  it('takes the clash back once the dates change', async () => {
    serve()
    show(<ScheduleTab caseData={caseData} />)
    await addCrew()
    expect(await screen.findByText(/剛查到撞期/)).toBeVisible()
    fireEvent.change(screen.getByLabelText('進場日'), { target: { value: '2027-03-01' } })
    expect(screen.queryByText(/剛查到撞期/)).not.toBeInTheDocument()
  })

  it('does not call a price that was already on the screen news', async () => {
    const server = serve({ last: { amount: 8000, trade: '水電', caseId: 3, caseName: '陳宅', startsOn: '2026-10-02' } }, [])
    const release = server.hold('GET /schedule')
    show(<ScheduleTab caseData={caseData} />)
    fireEvent.click(await screen.findByRole('button', { name: '排工班' }))
    fireEvent.change(await screen.findByLabelText('工種'), { target: { value: '水電' } })
    fireEvent.change(screen.getByLabelText('師傅'), { target: { value: '阿明' } })
    expect(await screen.findByDisplayValue('8000')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '加入排程' }))
    release()
    await waitFor(() => expect(posts(server)).toHaveLength(1))
    expect(screen.queryByText(/剛查到/)).not.toBeInTheDocument()
  })

  it('says that the clash check did not load instead of staying silent', async () => {
    const server = serve()
    server.fail('GET /schedule')
    show(<ScheduleTab caseData={caseData} />)
    await addCrew()
    expect(await screen.findByText(/還沒儲存/)).toBeVisible()
    expect(screen.getByText('沒查到這位師傅那幾天有沒有別的工地。')).toBeVisible()
    expect(posts(server)).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: '照樣儲存' }))
    await waitFor(() => expect(posts(server)).toHaveLength(1))
  })
})

describe('hints that did not load', () => {
  it('says why the invoice number is missing from the expense form', async () => {
    const server = heldServer({ 'GET /cases/7/profit': { body: null }, 'GET /cases/7/': { body: [] }, 'GET /crew-contacts': { body: [] }, 'GET /studio': { body: { ...completeStudio, issuesInvoices: true } } })
    const recover = server.fail('GET /studio')
    show(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: '記一筆支出' }))
    expect(await screen.findByText(/不確定要不要填進項發票號碼/)).toBeVisible()
    recover()
    fireEvent.click(screen.getByRole('button', { name: '再試一次' }))
    expect(await screen.findByLabelText(/^進項發票號碼（選填）/)).toBeVisible()
  })

  it('says that the confirmed selections did not load for a material order', async () => {
    const tile = { id: 3, location: '客浴', item: '地磚', spec: '冠軍 60x60', status: 'confirmed' }
    const server = heldServer({ 'GET /cases/7/material-orders': { body: { orders: [], trades: [] } }, 'GET /cases/7/selections': { body: [tile] } })
    const recover = server.fail('GET /cases/7/selections')
    show(<CaseMaterialOrders caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: '＋ 新增下訂' }))
    expect(await screen.findByText(/選材沒載入/)).toBeVisible()
    recover()
    fireEvent.click(screen.getByRole('button', { name: '再試一次' }))
    expect(await screen.findByLabelText('從已確認選材帶入（選填）')).toBeVisible()
  })

  it('does not send a weekly report that silently leaves out the schedule', async () => {
    const log = { id: 1, caseId: 7, logDate: '2026-12-22', summary: '配管', photoIds: [], concealedWork: false }
    const server = heldServer({ 'GET /cases/7/site-logs': { body: [log] }, 'GET /cases/7/schedule': { body: [] }, 'GET /cases/7/': { body: [] } })
    const recover = server.fail('GET /cases/7/schedule')
    show(<SiteLogsTab caseData={caseData} progressLink={{ token: '', shown: false, error: '', show: async () => undefined } as never} />)
    const retry = await screen.findByRole('button', { name: '沒載入，重試' })
    expect(screen.queryByRole('link', { name: '本週進度傳 LINE 給業主' })).toBeNull()
    recover()
    fireEvent.click(retry)
    expect(await screen.findByRole('link', { name: '本週進度傳 LINE 給業主' })).toBeVisible()
  })
})

describe('adding a selection on a slow network', () => {
  it('still suggests the trade that needs to see it', async () => {
    const server = heldServer({
      'POST /cases/7/selections': { status: 201, body: { id: 3 } as Partial<Selection> },
      'GET /cases/7/selections/decide-by': { body: null },
      'GET /cases/7/': { body: [] },
      'GET /cases/7/schedule': { body: [{ id: 1, trade: '泥作', doneAt: null }] },
    })
    const release = server.hold('GET /cases/7/schedule')
    show(<SelectionsTab caseData={caseData} />)
    fireEvent.click(await screen.findByRole('button', { name: '新增選材' }))
    fireEvent.change(screen.getByLabelText('項目'), { target: { value: '地磚' } })
    fireEvent.change(screen.getByLabelText('品牌、型號或色號'), { target: { value: '冠軍 60x60' } })
    fireEvent.click(screen.getByRole('button', { name: '加入選材' }))
    expect(await screen.findByRole('button', { name: '處理中…' })).toBeDisabled()
    release()
    await waitFor(() => expect(server.sent('POST', '/cases/7/selections')).toHaveLength(1))
    expect(server.sent('POST', '/cases/7/selections')[0].body).toMatchObject({ trade: '泥作' })
  })
})

describe('recording an expense on a slow network', () => {
  it('still files it under the trade of the crew once the contacts arrive', async () => {
    const server = heldServer({
      'POST /cases/7/expenses': { status: 201, body: { id: 1 } },
      'GET /cases/7/profit': { body: null },
      'GET /cases/7/': { body: [] },
      'GET /crew-contacts': { body: [{ id: 1, name: '阿明', aliases: [], trades: ['水電'], phone: '', note: '' }] },
      'GET /studio': { body: completeStudio },
    })
    const release = server.hold('GET /crew-contacts')
    show(<ExpensesTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: '記一筆支出' }))
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '5000' } })
    fireEvent.change(screen.getByLabelText('付給誰'), { target: { value: '阿明' } })
    fireEvent.click(screen.getByRole('button', { name: '記下支出' }))
    expect(await screen.findByRole('button', { name: '處理中…' })).toBeDisabled()
    release()
    await waitFor(() => expect(server.sent('POST', '/cases/7/expenses')).toHaveLength(1))
    expect(server.sent('POST', '/cases/7/expenses')[0].body).toMatchObject({ payee: '阿明', trade: '水電', amount: 5000 })
  })
})

describe('messages that depend on the schedule', () => {
  it('does not prepare a delay notice that silently leaves out the crews', async () => {
    const server = heldServer({ 'GET /cases/7/schedule': { body: [] }, 'POST /cases/7/progress-link': { body: { token: 'tok' } }, 'GET /cases/7/progress-link': { body: { token: 'tok' } } })
    const recover = server.fail('GET /cases/7/schedule')
    show(<FinishChangeNotice caseData={caseData} change={{ id: 1, caseId: 7, fromOn: '2027-01-10', toOn: '2027-01-20', reason: '缺料', changedAt: '' }} />)
    const prepare = screen.getByRole('button', { name: '傳延期說明給業主' })
    fireEvent.click(prepare)
    expect(await screen.findByRole('alert')).toHaveTextContent('網路不穩')
    recover()
    fireEvent.click(prepare)
    expect(await screen.findByText('延期說明，傳給業主')).toBeVisible()
  })
})

describe('typing the agreed pay before the last pay arrives', () => {
  it('keeps the chosen way of paying together with the typed amount', async () => {
    const server = heldServer({
      'GET /cases/7/crew-last-pay': { body: { last: { amount: 2800, perDay: true, trade: '木作', caseName: '林宅', startsOn: '2026-11-01' } } },
      'PUT /crew-assignments/5/agreed-pay': { body: { id: 5, trade: '木作', agreedPay: 65000 } },
    })
    const release = server.hold('GET /cases/7/crew-last-pay')
    show(<CrewPayQuickEdit crew={{ id: 5, caseId: 7, trade: '木作', crewName: '阿明' } as never} who="阿明" onSaved={() => undefined} sendsElsewhere />)
    fireEvent.click(screen.getByRole('button', { name: /還沒講好工錢/ }))
    fireEvent.change(await screen.findByLabelText('議定工錢（木作）'), { target: { value: '65000' } })
    release()
    await settleEffects()
    expect(screen.getByLabelText('議定工錢（木作）')).toHaveValue('65000')
    expect(screen.getByRole('button', { name: '包工' })).toHaveAttribute('aria-pressed', 'true')
  })
})
