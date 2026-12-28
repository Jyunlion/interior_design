import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import GuardedRouter from '../components/GuardedRouter.tsx'
import WrapUpPage from './WrapUpPage.tsx'

const now = '2026-12-26T10:00:00Z'
const day = '2026-12-26'
const tomorrow = '2026-12-27'

type Sent = { method: string; path: string; body: unknown }

let sent: Sent[]
let answers: Record<string, unknown>
let down: string

const crew = { id: 5, caseId: 1, caseName: '王宅', caseAddress: '中山路 1 號', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '0911', startsOn: tomorrow, endsOn: tomorrow, sundayWork: true, note: '', confirmedAt: null, doneAt: null, reschedule: null, shareToken: 'tok', sentAt: null, work: [], unfinished: [], photoIds: [] }
const meeting = { id: 9, caseId: 2, caseName: '林宅', caseAddress: '', createdAt: '', startsOn: tomorrow, startsAt: '10:00', title: '選材', place: '建材行', note: '', agreed: true, reply: null, clientName: '林小姐', clientPhone: '', progressToken: 'tok' }
const agreement = { id: 7, visitId: 5, contactId: 0, kind: 'price', text: '加 2400', crewName: '阿昌', toldAt: null, createdAt: now, datesSettled: false, visit: null }
const site = { caseId: 1, caseName: '王宅', log: null, photoIds: [21, 22] }
const orders = [1, 2, 3, 4].map((id) => ({ id, caseId: 1, caseName: '王宅', item: `料 ${id}`, vendor: '大同', note: '', trade: '' }))

function put(wrapUp: object, reminders: object = {}) {
  answers['/day-wrap-up'] = { day, sites: [], agreements: [], deliveries: [], missingDrawings: [], unseenChanges: [], payNotices: [], leaves: null, ...wrapUp }
  answers[`/day-reminders?day=${tomorrow}`] = { crews: [], appointments: [], ...reminders }
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(now))
  sent = []
  down = ''
  answers = { '/crew-dates-told': { sentAt: now }, '/cases/1/quick-records': { id: 50, addedToLog: false, changed: false } }
  put({})
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).replace(/^\/api/, '')
      const method = init?.method ?? 'GET'
      if (method !== 'GET') {
        sent.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      }
      const failed = down !== '' && path.startsWith(down)
      const known = Object.keys(answers).find((key) => path === key) ?? (path.startsWith('/day-reminders') ? `/day-reminders?day=${tomorrow}` : '')
      return Promise.resolve(new Response(JSON.stringify(failed ? { error: '壞了' } : (answers[known] ?? [])), { status: failed ? 500 : 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const open = () =>
  render(
    <GuardedRouter>
      <WrapUpPage />
    </GuardedRouter>,
  )
const press = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }))
const share = async (name: string) => {
  const link = await screen.findByRole('link', { name })
  link.addEventListener('click', (event) => event.preventDefault())
  fireEvent.click(link)
}

describe('今天收尾', () => {
  it('都收好了，給一句結論和明天第一件事的時間地點', async () => {
    put({}, { appointments: [meeting] })
    open()
    expect(await screen.findByText('今天都收好了')).toBeVisible()
    expect(screen.getByRole('link', { name: '10:00 林宅・選材' })).toHaveAttribute('href', '/cases/2?tab=schedule')
    expect(screen.getByRole('link', { name: '地圖：建材行' })).toBeVisible()
  })

  it('讀不到就說還不知道，不說收好了', async () => {
    down = '/day-wrap-up'
    open()
    expect(await screen.findByText(/還不知道收好了沒/)).toBeVisible()
    expect(screen.queryByText('今天都收好了')).toBeNull()
  })

  it('就地寫日誌，沒選的照片不放進去，復原會刪掉剛寫的', async () => {
    put({ sites: [site] })
    open()
    await press('寫兩句：王宅')
    await press('存到王宅')
    expect(await screen.findByText('寫一句今天做了什麼')).toBeVisible()
    fireEvent.change(screen.getByLabelText('今日施工內容'), { target: { value: '配管完成' } })
    await press('照片 2 放進日誌')
    await press('存到王宅')
    expect(await screen.findByText('王宅的日誌寫好了，1 張照片')).toBeVisible()
    expect(sent.find(({ path }) => path === '/cases/1/quick-records')?.body).toMatchObject({ siteLog: { logDate: day, summary: '配管完成', photoIds: [21] } })
    expect(screen.getByText('今天都收好了')).toBeVisible()
    await press(/^復原：王宅/)
    await waitFor(() => expect(sent.at(-1)).toMatchObject({ method: 'DELETE', path: '/site-logs/50' }))
    expect(await screen.findByRole('button', { name: '寫兩句：王宅' })).toBeVisible()
  })

  it('日誌存不進去，字還在', async () => {
    put({ sites: [site] })
    down = '/cases/1/quick-records'
    open()
    await press('寫兩句：王宅')
    fireEvent.change(screen.getByLabelText('今日施工內容'), { target: { value: '配管完成' } })
    await press('存到王宅')
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(screen.getByLabelText('今日施工內容')).toHaveValue('配管完成')
  })

  it('照片放進已經寫好的日誌，復原回原來那篇', async () => {
    const log = { id: 50, caseId: 1, logDate: day, summary: '配管完成', concealedWork: false, photoIds: [3], createdAt: now, crews: ['水電'] }
    put({ sites: [{ ...site, log }] })
    answers['/cases/1/quick-records'] = { id: 50, addedToLog: true, changed: false }
    open()
    await press('放進今天的日誌：王宅')
    await press('復原：王宅的日誌放進 2 張照片')
    await waitFor(() => expect(sent.at(-1)).toMatchObject({ method: 'PUT', path: '/site-logs/50', body: { summary: '配管完成', photoIds: [3], crews: ['水電'] } }))
  })

  it('明天進場：傳 LINE 提醒或電話確認，都能復原', async () => {
    put({}, { crews: [crew] })
    open()
    await share('LINE 提醒阿明')
    await press('復原：提醒過阿明，等對方回')
    await waitFor(() => expect(sent.map(({ path }) => path)).toEqual(['/crew-dates-told', '/crew-dates-told/undo']))
    await press('阿明電話確認了')
    await press('復原：阿明電話確認明天進場')
    await waitFor(() => expect(sent.slice(2).map(({ body }) => body)).toEqual([{ confirmed: true }, { confirmed: false }]))
  })

  it('明天進場還缺圖就不說收好了，一次關掉這案的提醒，能復原', async () => {
    put({ missingDrawings: [{ caseId: 1, caseName: '王宅', trades: ['水電'], names: ['水電開關插座圖'] }] })
    open()
    expect(await screen.findByText('還有 1 件沒收')).toBeVisible()
    expect(screen.getByRole('link', { name: '補圖：王宅' })).toHaveAttribute('href', '/cases/1?tab=documents')
    expect(screen.queryByRole('button', { name: /略過/ })).toBeNull()
    await press('圖用 LINE 傳，這案不提醒：王宅')
    expect(await screen.findByText('今天都收好了')).toBeVisible()
    await press('復原：王宅的圖用 LINE 傳，不再提醒缺圖')
    await waitFor(() => expect(sent).toEqual([true, false].map((off) => ({ method: 'PUT', path: '/cases/1/drawing-set/reminder', body: { off } }))))
    expect(await screen.findByText('還有 1 件沒收')).toBeVisible()
  })

  it('師傅還沒看過的修改就地傳 LINE，略過也不說收完了', async () => {
    put({ unseenChanges: [{ caseId: 1, caseName: '王宅', assignmentId: 5, trade: '水電', crewName: '阿明', drawings: ['配電圖 第 2 版'], sections: [] }] })
    answers['/cases/1/schedule'] = [crew]
    answers['/cases/1/drawing-views'] = { views: [], crews: [{ assignmentId: 5, state: 'unopened', title: '配電圖', version: 2, changes: [{ version: 2, note: '插座右移' }] }] }
    answers['/schedule/5/link'] = { token: 'tok' }
    open()
    await press(/^今天先略過：水電 阿明/)
    expect(screen.getByText('明天還有 1 組師傅沒看過修改')).toBeVisible()
    expect(screen.queryByText(/今天收完了/)).toBeNull()
    fireEvent.click(screen.getByText('今天略過的 1 件'))
    await press(/^復原：水電 阿明/)
    await press('準備訊息給阿明')
    await screen.findByRole('link', { name: 'LINE 傳給阿明' })
    expect(decodeURIComponent(screen.getByRole('link', { name: 'LINE 傳給阿明' }).getAttribute('href') ?? '')).toContain('圖面：配電圖 第 2 版（插座右移）')
    await share('LINE 傳給阿明')
    expect(screen.getByText('今天都收好了')).toBeVisible()
    await press('復原：傳給阿明了，等對方看')
    expect(await screen.findByText('還有 1 件沒收')).toBeVisible()
  })

  it('請師傅回來改的傳 LINE 就收好，還不急的列在下面', async () => {
    const fix = { issueId: 4, assignmentId: 12, trade: '水電', crewName: '老陳', forTrade: '木作', state: 'waiting', sentOn: '2026-12-25', neededOn: tomorrow, caseId: 1, caseName: '王宅', description: '出線盒歪了', hasPhotos: true }
    answers['/schedule/12/link'] = { token: 'fixer' }
    put({ crewFixes: [fix, { ...fix, issueId: 6, trade: '泥作', crewName: '阿土', sentOn: day }] })
    open()
    expect(await screen.findByText('還有 1 件沒收')).toBeVisible()
    expect(screen.getByRole('link', { name: '等泥作 阿土回來改' })).toHaveAttribute('href', '/cases/1?tab=schedule#crew-issues')
    await press('準備訊息給水電 老陳')
    await share('LINE 傳給水電 老陳')
    expect(await screen.findByText('傳給水電 老陳了，等對方回來改')).toBeVisible()
    expect(sent.map(({ path }) => path)).toEqual(['/schedule/12/link', '/crew-issues/4/fix/sent'])
  })

  it('電話講好的傳給師傅，復原改回還沒傳', async () => {
    put({ agreements: [agreement] })
    open()
    await share('LINE 請他回一聲：阿昌')
    await press('復原：傳給阿昌，請他回一聲')
    await waitFor(() => expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual(['POST /phone-agreements/7/told', 'DELETE /phone-agreements/7/told']))
  })

  it('不用寫日誌的略過，之後可以拿回來', async () => {
    put({ sites: [site] })
    const { unmount } = open()
    await press(/^今天不用寫日誌：王宅/)
    expect(screen.getByText('今天收完了，略過 1 件')).toBeVisible()
    unmount()
    open()
    expect(await screen.findByText('今天收完了，略過 1 件')).toBeVisible()
    fireEvent.click(screen.getByText('今天略過的 1 件'))
    await press('復原：王宅')
    expect(await screen.findByText('還有 1 件沒收')).toBeVisible()
    expect(localStorage.getItem('wrapUpSkips')).not.toContain('王宅')
  })

  it('很多筆到貨先收成一行', async () => {
    put({ deliveries: orders })
    open()
    expect(await screen.findByText('還有 4 件沒收')).toBeVisible()
    expect(screen.queryByRole('button', { name: '記支出：料 3' })).toBeNull()
    await press(/^還有 2 筆到貨沒記支出/)
    expect(screen.getByRole('button', { name: '記支出：料 4' })).toBeVisible()
  })

  it('不用記支出算收好，不算略過，重開還在，也能復原', async () => {
    put({ deliveries: orders.slice(0, 1) })
    const { unmount } = open()
    await press(/^不用記支出：料 1/)
    expect(screen.getByText('今天都收好了')).toBeVisible()
    expect(screen.queryByText(/略過/)).toBeNull()
    unmount()
    open()
    expect(await screen.findByText('今天都收好了')).toBeVisible()
    fireEvent.click(screen.getByText('不用記支出的 1 件'))
    await press('復原：料 1')
    expect(await screen.findByText('還有 1 件沒收')).toBeVisible()
  })

  it('好幾筆到貨一次標不用記支出，沒勾的留著', async () => {
    put({ deliveries: orders })
    open()
    await press(/^4 筆到貨/)
    fireEvent.click(screen.getByRole('checkbox', { name: /^料 2/ }))
    await press('3 筆不用記支出')
    expect(screen.getByText('還有 1 件沒收')).toBeVisible()
    expect(screen.getByRole('img', { name: '收好 3 件，共 4 件' })).toBeVisible()
    expect(screen.getByRole('button', { name: '記支出：料 2' })).toBeVisible()
    expect(screen.getByText('不用記支出的 3 件')).toBeVisible()
    expect(sent).toEqual([])
  })

  const paidTo = (id: number, name: string) => ({ name, paidOn: day, total: 5000, items: [{ expenseId: id, caseId: 1, caseName: '王宅', payee: name, trade: '水電', amount: 5000, spentOn: day, paidOn: day, note: '' }] })

  it('付了款還沒通知的，傳 LINE 就收好，復原會再列；略過不算收好', async () => {
    put({ payNotices: [paidTo(31, '阿明')] })
    open()
    const line = await screen.findByRole('link', { name: 'LINE 傳付款通知：阿明' })
    expect(new URL(line.getAttribute('href') ?? '').searchParams.get('text')).toContain('匯出，共 NT$ 5,000')
    expect(screen.queryByRole('button', { name: /位都不用通知/ })).toBeNull()
    await press(/^今天先略過：阿明/)
    expect(screen.getByRole('status')).toHaveTextContent('還有 1 位師傅沒通知付款')
    expect(screen.queryByText(/都收好了|收完了/)).toBeNull()
    fireEvent.click(screen.getByText('今天略過的 1 件'))
    await press(/^復原：阿明/)
    await share('LINE 傳付款通知：阿明')
    expect(await screen.findByText('今天都收好了')).toBeVisible()
    await press('復原：付款通知傳給阿明了')
    expect(await screen.findByRole('link', { name: 'LINE 傳付款通知：阿明' })).toBeVisible()
    expect(sent).toEqual([
      { method: 'PUT', path: '/pay-notices', body: { expenseIds: [31], state: 'told' } },
      { method: 'PUT', path: '/pay-notices', body: { expenseIds: [31], state: 'waiting' } },
    ])
  })

  it('離開前沒人確認，按一下我確認過了就收好，可以復原', async () => {
    put({ leaves: [] })
    answers[`/schedule?from=${day}&to=${tomorrow}`] = [{ ...crew, startsOn: day, endsOn: day, dayRate: 2800, laborDays: [{ workOn: day, workers: 1 }] }]
    open()
    const group = await screen.findByRole('region', { name: '離開工地前' })
    expect(group).toHaveTextContent('王宅離開前沒人確認')
    await press('我確認過了：王宅')
    expect(await screen.findByText('王宅的水、電、門我確認過了')).toBeVisible()
    await press('復原：王宅的水、電、門我確認過了')
    expect(await screen.findByRole('button', { name: '我確認過了：王宅' })).toBeVisible()
    expect(sent.map(({ method, path }) => [method, path])).toEqual([
      ['PUT', '/cases/1/leave-check'],
      ['DELETE', '/cases/1/leave-check'],
    ])
  })

  it('很多位沒通知先列三位，可以一次標都不用通知', async () => {
    put({ payNotices: [31, 32, 33, 34, 35].map((id) => paidTo(id, `師傅${id}`)) })
    open()
    expect(await screen.findAllByRole('link', { name: /^LINE 傳付款通知/ })).toHaveLength(3)
    expect(screen.getByRole('button', { name: /還有 2 位還沒通知/ })).toBeVisible()
    await press('不用通知：師傅31')
    await screen.findByText('不用通知師傅31')
    down = '/pay-notices'
    await press('這 4 位都不用通知')
    expect(await screen.findByRole('alert')).toBeVisible()
    down = ''
    await press('這 4 位都不用通知')
    expect(await screen.findByText('今天都收好了')).toBeVisible()
    expect(sent.at(-1)?.body).toEqual({ expenseIds: [32, 33, 34, 35], state: 'notNeeded' })
  })

  it('寫到一半的支出接著寫', async () => {
    const draft = { id: '1700000000001', kind: 'expense', caseId: 1, caseName: '王宅', day, value: { amount: '', invoiceNo: '', input: { spentOn: day, payee: '五金行', trade: '', amount: 0, note: '', paid: true, paidOn: day, photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '' } }, photosWaiting: 0, photoCases: {}, savedAt: now, key: 'k'.repeat(32), pressed: null, refused: '' }
    localStorage.setItem(`quickDraft:${draft.id}`, JSON.stringify(draft))
    answers['/cases'] = [{ id: 1, name: '王宅' }]
    open()
    await press('繼續寫：支出還沒打金額')
    expect(await screen.findByRole('dialog')).toBeVisible()
    await waitFor(() => expect(screen.getByDisplayValue('五金行')).toBeVisible())
  })
})
