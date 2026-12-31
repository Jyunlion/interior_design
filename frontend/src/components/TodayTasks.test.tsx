import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case } from '../api/types.ts'
import { endRound, useTaskRound } from '../lib/taskRound.ts'
import { useHomeTasks } from '../lib/useHomeTasks.ts'
import TodayTasks from './TodayTasks.tsx'
import { heldServer } from '../test/heldServer.ts'
import { settleEffects } from '../test/settle.ts'

function billingCase(name: string, summary: Record<string, unknown> = { billingReady: 1 }): Case {
  return { id: 1, name, warranty: null, summary } as unknown as Case
}

function stubApi(snoozes: unknown[]) {
  const calls: { method: string; url: string; body: string }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push({ method, url, body: String(init?.body ?? '') })
      const body = url.endsWith('/task-snoozes') && method === 'GET' ? snoozes : []
      return Promise.resolve(new Response(method === 'GET' ? JSON.stringify(body) : null, { status: method === 'GET' ? 200 : 204, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return calls
}

function Home({ cases, notices, children }: { cases: Case[]; notices?: string[]; children?: ReactNode }) {
  return (
    <TodayTasks cases={cases} list={useHomeTasks(cases, true)} notices={notices} onReminded={() => {}}>
      {children}
    </TodayTasks>
  )
}

function renderTasks(cases: Case[], notices?: string[], children?: ReactNode) {
  return render(
    <MemoryRouter>
      <Home cases={cases} notices={notices}>
        {children}
      </Home>
    </MemoryRouter>,
  )
}

describe('TodayTasks snooze', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('leads a design step due today or tomorrow to the meeting agenda', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T04:00:00Z'))
    stubApi([])
    const { unmount } = renderTasks([billingCase('林宅', { designStepsDue: [{ name: '提案與風格', dueOn: '2026-12-20' }] })])
    expect(await screen.findByRole('link', { name: '準備這次要談的：林宅' })).toHaveAttribute('href', '/cases/1/agenda?from=home')
    unmount()
    renderTasks([billingCase('林宅', { designStepsDue: [{ name: '提案與風格', dueOn: '2026-12-18' }] })])
    expect(await screen.findByRole('link', { name: /提案與風格/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /準備這次要談的/ })).toBeNull()
  })

  it('says how long the oldest answer has been missing, apart from the words a snooze remembers', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T04:00:00Z'))
    const calls = stubApi([])
    const asked = (id: number, name: string, since: string) => ({ ...billingCase(name, { openClientRequests: 1, waitingSince: { clientReplies: since } }), id })
    renderTasks([asked(1, '林宅', '2026-12-16'), asked(2, '王宅', '2026-12-02')])
    expect(await screen.findByText('最久等了 17 天')).toHaveClass('text-warning')
    fireEvent.click(screen.getByRole('button', { name: /^共 2 案/ }))
    expect(screen.getByText('等了 3 天')).not.toHaveClass('text-warning')
    fireEvent.click(screen.getByRole('button', { name: /^稍後再提醒：.*林宅/ }))
    fireEvent.click(screen.getByRole('button', { name: /^明天 .*林宅/ }))
    await waitFor(() => expect(calls.some(({ method }) => method === 'PUT')).toBe(true))
    expect(calls.find(({ method }) => method === 'PUT')?.body).not.toMatch(/等了/)
  })

  it('snoozes a row until tomorrow or next Monday and lists it under 已延後', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T04:00:00Z'))
    const calls = stubApi([])
    renderTasks([billingCase('林宅')])
    fireEvent.click(await screen.findByRole('button', { name: '稍後再提醒：可以請款 1 期（林宅）' }))
    expect(screen.getByRole('button', { name: '下週一 12/21 再提醒：可以請款 1 期（林宅）' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '下週一 12/21 再提醒：可以請款 1 期（林宅）' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: /可以請款 1 期/ })).toBeNull())
    const put = calls.find((call) => call.method === 'PUT')
    expect(JSON.parse(put?.body ?? '{}')).toEqual({ taskKey: 'billing', fingerprint: 'billing-1|可以請款 1 期|林宅', until: '2026-12-21' })
    fireEvent.click(screen.getByRole('button', { name: '已延後 1 項' }))
    expect(screen.getByText('12/21 再提醒')).toBeInTheDocument()
  })

  it('keeps what was just postponed when the list of earlier ones answers late', async () => {
    const api = heldServer({
      'GET /task-snoozes': { body: [{ taskKey: 'billing', fingerprint: 'billing-1|可以請款 1 期|陳宅', until: '2099-01-01' }] },
      'PUT /task-snoozes': { body: {} },
    })
    const release = api.hold('GET /task-snoozes')
    renderTasks([billingCase('林宅')])
    fireEvent.click(await screen.findByRole('button', { name: '稍後再提醒：可以請款 1 期（林宅）' }))
    fireEvent.click(screen.getByRole('button', { name: /^明天 .* 再提醒：可以請款 1 期（林宅）$/ }))
    await waitFor(() => expect(screen.queryByRole('link', { name: /可以請款 1 期/ })).toBeNull())
    release()
    await settleEffects()
    expect(screen.queryByRole('link', { name: /可以請款 1 期/ })).toBeNull()
    expect(screen.getByRole('button', { name: '已延後 1 項' })).toBeInTheDocument()
  })

  it('shows dates on the options and distinct dates on Sunday', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-20T04:00:00Z'))
    stubApi([])
    renderTasks([billingCase('林宅')])
    fireEvent.click(await screen.findByRole('button', { name: '稍後再提醒：可以請款 1 期（林宅）' }))
    expect(screen.getByRole('button', { name: '明天 12/21 再提醒：可以請款 1 期（林宅）' })).toHaveTextContent('明天 12/21')
    expect(screen.getByRole('button', { name: '下週一 12/28 再提醒：可以請款 1 期（林宅）' })).toHaveTextContent('下週一 12/28')
  })

  it('lists snoozed items with detail and date', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T04:00:00Z'))
    stubApi([{ taskKey: 'billing', fingerprint: '可以請款 1 期|林宅', until: '2026-12-21' }])
    renderTasks([billingCase('林宅')])
    fireEvent.click(await screen.findByRole('button', { name: '已延後 1 項' }))
    expect(screen.getByText('林宅')).toBeInTheDocument()
    expect(screen.getByText('12/21 再提醒')).toBeInTheDocument()
  })

  it('un-snoozes from the 已延後 list', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T04:00:00Z'))
    const calls = stubApi([{ taskKey: 'billing', fingerprint: '可以請款 1 期|林宅', until: '2026-12-21' }])
    renderTasks([billingCase('林宅')])
    fireEvent.click(await screen.findByRole('button', { name: '已延後 1 項' }))
    fireEvent.click(screen.getByRole('button', { name: '取消延後：可以請款 1 期' }))
    expect(await screen.findByRole('link', { name: /可以請款 1 期/ })).toBeInTheDocument()
    expect(calls.some((call) => call.method === 'POST' && call.url.endsWith('/task-snoozes/clear'))).toBe(true)
    expect(screen.queryByRole('button', { name: /已延後/ })).toBeNull()
  })

  it('still shows a new, different occurrence of a snoozed task', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T04:00:00Z'))
    stubApi([{ taskKey: 'billing', fingerprint: '可以請款 1 期|林宅', until: '2026-12-21' }])
    renderTasks([billingCase('林宅', { billingReady: 2 })])
    expect(await screen.findByRole('link', { name: /可以請款 2 期/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /已延後/ })).toBeNull()
  })

  it('offers only tomorrow for delay risk', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T04:00:00Z'))
    stubApi([])
    renderTasks([billingCase('林宅', { delayRisks: [{ trade: '水電', crewName: '阿明', reason: 'unfinished' }] })])
    fireEvent.click(await screen.findByRole('button', { name: '稍後再提醒：林宅・可能延誤' }))
    expect(screen.getByRole('button', { name: '明天 12/20 再提醒：林宅・可能延誤' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /下週一/ })).toBeNull()
  })
})

describe('TodayTasks groups', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  const inCase = (id: number, name: string, summary: Record<string, unknown>) => ({ id, name, warranty: null, finishOn: '', acceptedAt: null, needsPermit: false, summary }) as unknown as Case
  const titles = (list: HTMLElement) => [...list.querySelectorAll('.group__title')].map((title) => title.textContent)

  it('shows the first three urgent things and opens the rest in place', async () => {
    stubApi([])
    renderTasks([inCase(1, '林宅', { openCrewIssues: 1, waitingCrewIssues: 1, crewChangeDrafts: [4], crewResultsToTell: [5], paymentOverdueDays: 3, pendingTransferReports: 1, billingReady: 1, overdueDeposits: 1 })])
    const more = await screen.findByRole('button', { name: '還有 4 件' })
    const urgent = more.closest('ul') as HTMLElement
    expect(titles(urgent)).toEqual(['師傅停下來等你回覆 1 件', '草稿還沒傳給業主，師傅停工中 1 張', '變更單的結果還沒告訴師傅 1 件'])
    fireEvent.click(more)
    expect(titles(urgent).slice(3)).toEqual(['業主已回報匯款，等你確認 1 筆', '請款逾期 3 天', '可以請款 1 期', '押金到期未退 1 筆'])
    fireEvent.click(screen.getByRole('button', { name: '收起' }))
    expect(titles(urgent)).toHaveLength(3)
  })

  it('puts people waiting on an answer right after a standstill and before money and dates', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-22T04:00:00Z'))
    stubApi([])
    renderTasks([inCase(1, '林宅', { billingReady: 1, overdueDeposits: 1, workOrdersQuestioned: [8], selectionsToRedo: 1, openCrewRequests: 1, nextCrewRequest: { item: '矽利康', quantity: '', neededOn: '2026-12-20' } }), inCase(2, '陳宅', { listsAsked: ['cabinets'] })])
    fireEvent.click(await screen.findByRole('button', { name: '還有 3 件' }))
    const urgent = screen.getByRole('button', { name: '收起' }).closest('ul') as HTMLElement
    expect(titles(urgent)).toEqual(['業主回覆待看 1 件', '師傅說發包單不對 1 份', '業主都不喜歡，要補新選項 1 項', '師傅要的：矽利康，逾期 2 天', '可以請款 1 期', '押金到期未退 1 筆'])
  })

  it('does not fold a single leftover row', async () => {
    stubApi([])
    renderTasks([inCase(1, '林宅', { openCrewIssues: 1, waitingCrewIssues: 1, billingReady: 1, pendingTransferReports: 1, overdueDeposits: 1 })])
    expect(await screen.findByText('押金到期未退 1 筆')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^還有/ })).toBeNull()
  })

  it('merges the rest into groups that say what is inside and open in place, with snooze on each row', async () => {
    const calls = stubApi([])
    renderTasks([inCase(1, '林宅', { clientTodos: 5, clientRemindsDue: 2, pendingCrewClaims: 2, crewDoneToConfirm: 1, openPunchItems: 4, unpaidLabor: 1, unpaidLaborAmount: 2500 })])
    const list = await screen.findByRole('list', { name: '不急的事' })
    expect(titles(list)).toEqual(['該提醒業主 2 件', '等你回覆', '其他提醒'])
    const reply = screen.getByRole('button', { name: /^等你回覆 3 件/ })
    expect(reply).toHaveTextContent('師傅請款待核對 2 筆、師傅完工待確認 1 項')
    fireEvent.click(reply)
    expect(screen.getByRole('link', { name: /^師傅完工待確認 1 項\s?林宅/ })).toHaveAttribute('href', '/cases/1?tab=schedule')
    fireEvent.click(screen.getByRole('button', { name: '稍後再提醒：師傅請款待核對 2 筆（林宅）' }))
    fireEvent.click(screen.getByRole('button', { name: /^明天 .* 再提醒：師傅請款待核對 2 筆/ }))
    await waitFor(() => expect(screen.queryByRole('link', { name: /師傅請款待核對/ })).toBeNull())
    expect(calls.some(({ method, body }) => method === 'PUT' && body.includes('"taskKey":"crewClaims"'))).toBe(true)
    expect(screen.getByRole('link', { name: /^師傅完工待確認 1 項/ })).toBeInTheDocument()
  })

  const twoCases = () => [inCase(1, '林宅', { billingReady: 1 }), inCase(2, '陳宅', { billingReady: 2 })]
  const puts = (calls: ReturnType<typeof stubApi>) => calls.filter(({ method }) => method === 'PUT').map(({ body }) => (JSON.parse(body) as { fingerprint: string }).fingerprint)

  it('postpones only the case a row names and shows the next case in its place', async () => {
    const calls = stubApi([])
    renderTasks(twoCases())
    fireEvent.click(await screen.findByRole('button', { name: '稍後再提醒：可以請款 3 期' }))
    const only = within(screen.getByRole('group', { name: '只延後這一案' }))
    fireEvent.click(only.getByRole('button', { name: /^明天 .* 再提醒：可以請款 1 期（林宅）$/ }))
    const next = await screen.findByRole('link', { name: /可以請款 2 期\s?陳宅/ })
    expect(screen.queryByRole('link', { name: /林宅/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /還有/ })).toBeNull()
    expect(screen.queryByRole('group', { name: /延後/ })).toBeNull()
    expect(puts(calls)).toEqual(['billing-1|可以請款 1 期|林宅'])
    expect(screen.getByRole('status')).toHaveTextContent(/^「可以請款 1 期（林宅）」已延後，.* 再提醒$/)
    await waitFor(() => expect(next).toHaveFocus())
    fireEvent.click(screen.getByRole('button', { name: '已延後 1 項' }))
    fireEvent.click(screen.getByRole('button', { name: '取消延後：可以請款 1 期（林宅）' }))
    expect(await screen.findByRole('link', { name: /可以請款 3 期\s?先看林宅/ })).toHaveAttribute('href', '/cases/1?tab=payments#billing-due')
  })

  it('gives every opened case its own 稍後', async () => {
    const calls = stubApi([])
    renderTasks(twoCases())
    fireEvent.click(await screen.findByRole('button', { name: '共 2 案：可以請款 3 期' }))
    expect(within(screen.getByRole('list', { name: '可以請款 3 期' })).getAllByRole('link').map((link) => link.textContent)).toEqual(['可以請款 1 期林宅›', '可以請款 2 期陳宅›', '可以請款 3 期，一起看 ›'])
    expect(screen.getByRole('link', { name: '可以請款 3 期，一起看 ›' })).toHaveAttribute('href', '/money#billable')
    fireEvent.click(screen.getByRole('button', { name: '稍後再提醒：可以請款 2 期（陳宅）' }))
    expect(screen.queryByText('2 案都延後')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^明天 .* 再提醒：可以請款 2 期（陳宅）$/ }))
    await waitFor(() => expect(screen.queryByRole('link', { name: /陳宅/ })).toBeNull())
    expect(screen.getByRole('link', { name: /林宅/ })).toBeInTheDocument()
    expect(puts(calls)).toEqual(['billing-2|可以請款 2 期|陳宅'])
  })

  it('can still postpone every case of a row, labelled as such', async () => {
    const calls = stubApi([])
    renderTasks(twoCases())
    fireEvent.click(await screen.findByRole('button', { name: '稍後再提醒：可以請款 3 期' }))
    fireEvent.click(within(screen.getByRole('group', { name: '2 案都延後' })).getByRole('button', { name: /^明天/ }))
    expect(await screen.findByRole('button', { name: '已延後 2 項' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /可以請款/ })).toBeNull()
    expect(puts(calls)).toEqual(['billing-1|可以請款 1 期|林宅', 'billing-2|可以請款 2 期|陳宅'])
  })

  const postpone = async (name: RegExp) => {
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^稍後再提醒：.*${name.source}`) }))
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^明天 .* 再提醒：.*${name.source}`) }))
    await screen.findByRole('button', { name: new RegExp(`^復原：.*${name.source}`) })
  }

  it('leaves 已延後 where each postponed row was, and puts it back there', async () => {
    stubApi([])
    renderTasks([inCase(1, '林宅', { crewResultsToTell: [5], billingReady: 1, pendingTransferReports: 1, overdueDeposits: 1 })])
    const urgent = (await screen.findByText('押金到期未退 1 筆')).closest('ul') as HTMLElement
    const before = titles(urgent)
    await postpone(/可以請款 1 期/)
    await postpone(/匯款/)
    const notes = screen.getAllByText(/^已延後，.* 再提醒$/)
    expect(notes.map((note) => note.closest('li')?.getAttribute('data-task'))).toEqual(['transferReports', 'billing'])
    expect([...urgent.querySelectorAll('[data-task]')].map((row) => row.getAttribute('data-task'))).toEqual(['crewResults', 'transferReports', 'billing', 'overdueDeposits'])
    fireEvent.click(screen.getByRole('button', { name: /^復原：可以請款 1 期/ }))
    fireEvent.click(screen.getByRole('button', { name: /^復原：.*匯款/ }))
    await waitFor(() => expect(titles(urgent)).toEqual(before))
    expect(screen.queryByRole('button', { name: /已延後/ })).toBeNull()
  })

  it('keeps an opened group in place after its last rows are postponed', async () => {
    stubApi([])
    renderTasks([inCase(1, '林宅', { pendingCrewClaims: 2, crewDoneToConfirm: 1 })])
    fireEvent.click(await screen.findByRole('button', { name: /^等你回覆 3 件/ }))
    await postpone(/師傅請款待核對/)
    await postpone(/師傅完工待確認/)
    expect(screen.getByRole('button', { name: /^等你回覆 都延後了/ })).toBeInTheDocument()
    const group = screen.getByRole('list', { name: '等你回覆' })
    expect(within(group).getAllByRole('button', { name: /^復原：/ })).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: '已延後 2 項' }))
    fireEvent.click(screen.getByRole('button', { name: /^取消延後：師傅完工/ }))
    expect(await within(group).findByRole('link', { name: /^師傅完工待確認 1 項/ })).toBeInTheDocument()
    expect(within(group).getAllByRole('button', { name: /^復原：/ })).toHaveLength(1)
  })

  it('leaves 已延後 between the cases of an opened row, also when only one case is left', async () => {
    stubApi([])
    renderTasks([...twoCases(), inCase(3, '王宅', { billingReady: 1 })])
    fireEvent.click(await screen.findByRole('button', { name: /^共 3 案/ }))
    const names = () => [...document.querySelectorAll('.today-tasks__more > .today-tasks__row')].map((row) => row.textContent?.match(/[林陳王]宅/)?.[0])
    const listed = names()
    await postpone(new RegExp(listed[1] as string))
    expect(names()).toEqual(listed)
    await postpone(new RegExp(listed[2] as string))
    expect(screen.getAllByText(/^已延後，/)).toHaveLength(2)
    expect(screen.getByRole('link', { name: new RegExp(listed[0] as string) })).toBeInTheDocument()
  })

  it('takes back every case postponed together', async () => {
    const calls = stubApi([])
    renderTasks(twoCases())
    fireEvent.click(await screen.findByRole('button', { name: '稍後再提醒：可以請款 3 期' }))
    fireEvent.click(within(screen.getByRole('group', { name: '2 案都延後' })).getByRole('button', { name: /^明天/ }))
    const undo = await screen.findByRole('button', { name: '復原：2 案「可以請款 3 期」' })
    await waitFor(() => expect(undo).toHaveFocus())
    fireEvent.click(undo)
    expect(await screen.findByRole('button', { name: '共 2 案：可以請款 3 期' })).toBeInTheDocument()
    expect(calls.filter(({ url }) => url.endsWith('/task-snoozes/clear'))).toHaveLength(2)
  })

  it('returns to 稍後 when postponing is cancelled', async () => {
    stubApi([])
    renderTasks(twoCases())
    fireEvent.click(await screen.findByRole('button', { name: '稍後再提醒：可以請款 3 期' }))
    screen.getByRole('button', { name: '取消' }).focus()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.queryByRole('group', { name: /延後/ })).toBeNull()
    expect(screen.getByRole('button', { name: '稍後再提醒：可以請款 3 期' })).toHaveFocus()
  })

  it('folds the studio and backup notices into 其他提醒, but shows a lone notice as it is', async () => {
    stubApi([])
    const { unmount } = renderTasks([inCase(1, '林宅', { openPunchItems: 1 })], ['備份資料'], <p>下載備份</p>)
    const others = await screen.findByRole('button', { name: /^其他提醒 2 件/ })
    expect(others).toHaveTextContent('驗收缺失 1 項、備份資料')
    expect(screen.getByText('下載備份')).not.toBeVisible()
    fireEvent.click(others)
    expect(screen.getByText('下載備份')).toBeVisible()
    unmount()
    renderTasks([inCase(1, '林宅', {})], ['備份資料'], <p>下載備份</p>)
    expect(await screen.findByText('下載備份')).toBeVisible()
    expect(screen.queryByRole('heading', { name: '今天要做的事' })).toBeNull()
  })

  it('starts a round from the opened task, but not when it opens in another tab', async () => {
    stubApi([])
    const opened = vi.fn()
    function Watching() {
      opened(useTaskRound()?.openedKey)
      return null
    }
    render(
      <MemoryRouter>
        <Watching />
        <Home cases={[billingCase('陳宅')]} />
      </MemoryRouter>,
    )
    const task = await screen.findByRole('link', { name: /^可以請款/ })
    fireEvent.click(task, { ctrlKey: true })
    expect(opened).not.toHaveBeenCalledWith('billing-1')
    fireEvent.click(task)
    expect(opened).toHaveBeenLastCalledWith('billing-1')
    act(endRound)
  })
})
