import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client.ts'
import type { Appointment, AwayPeriod, Case, CrewAssignment, MaterialDelivery } from '../api/types.ts'
import { todayInTaipei } from '../lib/format.ts'
import { lastVisitDay } from '../lib/todayAgenda.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import TodayAgenda from './TodayAgenda.tsx'

function crew(id: number, trade: string, startsOn: string, endsOn: string, extra: Partial<CrewAssignment> = {}): CrewAssignment {
  return { id, caseId: 1, caseName: '王宅', caseAddress: '', siteRules: '', trade, crewName: '', crewPhone: '', startsOn, endsOn, note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, agreedPay: null, sundayWork: false, claimedPay: 0, ...extra }
}

function visit(id: number, startsAt: string, title: string, extra: Partial<Appointment> = {}): Appointment {
  return { id, caseId: 2, caseName: '林宅', createdAt: '', startsOn: '2026-12-23', startsAt, title, place: '', note: '', agreed: false, reply: null, ...extra } as Appointment
}

const caseWith = (deliveriesToday?: MaterialDelivery[]) => ({ id: 1, name: '王宅', summary: { deliveriesToday } }) as unknown as Case

type Answers = { away?: AwayPeriod[]; visits?: Appointment[] | Error; crews?: CrewAssignment[] | Error }

function stubToday(answers: Answers, now = '2026-12-23T02:00:00Z') {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(now))
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      calls.push(String(input))
      const body = (String(input).includes('/away-periods') ? answers.away : String(input).includes('/appointments') ? answers.visits : answers.crews) ?? []
      const failed = body instanceof Error
      return Promise.resolve(new Response(JSON.stringify(failed ? { error: '壞了' } : body), { status: failed ? 500 : 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return calls
}

function Agenda({ cases }: { cases: Case[] }) {
  const today = todayInTaipei()
  return <TodayAgenda cases={cases} visits={useLoaded(today, () => api.listAppointments(today, lastVisitDay(today)))} />
}

function renderAgenda(cases = [caseWith()]) {
  return render(
    <MemoryRouter>
      <Agenda cases={cases} />
    </MemoryRouter>,
  )
}

const rowTexts = () => within(screen.getByRole('region', { name: '今天的行程' })).getAllByRole('listitem').map((row) => row.querySelector('.group__link')?.textContent)

describe('TodayAgenda', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('下午四點後多一行今天收尾，之前沒有', async () => {
    stubToday({}, '2026-12-23T07:00:00Z')
    const early = renderAgenda()
    expect(await screen.findByText('今天沒有排行程')).toBeVisible()
    expect(screen.queryByRole('link', { name: /今天收尾/ })).toBeNull()
    early.unmount()
    stubToday({}, '2026-12-23T08:30:00Z')
    renderAgenda()
    expect(await screen.findByRole('link', { name: /今天收尾/ })).toHaveAttribute('href', '/wrap-up')
  })

  it.each([
    ['前一天', '2026-12-24', '2026-12-26', '明天起不在：12/24（四）～12/26（六） ›'],
    ['不在的期間', '2026-12-22', '2026-12-24', '這幾天不在，12/25（五）回來 ›'],
    ['最後一天', '2026-12-23', '2026-12-23', '今天不在，明天回來 ›'],
  ])('%s有一行說不在，不露出備註', async (_, startsOn, endsOn, text) => {
    stubToday({ away: [{ id: 1, startsOn, endsOn, note: '回診' }] })
    renderAgenda([])
    expect(await screen.findByRole('link', { name: text })).toHaveAttribute('href', '/studio/days-away')
    expect(screen.queryByText(/回診/)).toBeNull()
  })

  it('還有兩天以上或已經回來時不說', async () => {
    stubToday({ away: [{ id: 1, startsOn: '2026-12-25', endsOn: '2026-12-26', note: '' }, { id: 2, startsOn: '2026-12-20', endsOn: '2026-12-22', note: '' }] })
    renderAgenda()
    expect(await screen.findByText('今天沒有排行程')).toBeVisible()
    expect(screen.queryByRole('link', { name: /不在/ })).toBeNull()
  })

  it.each([
    ['一個工地直接開那案', [crew(5, '木作', '2026-12-20', '2026-12-28')], [], '/cases/1/site-visit'],
    ['兩個工地先選', [crew(5, '木作', '2026-12-20', '2026-12-28')], [visit(1, '15:00', '討論')], '/site-visit'],
  ])('到場清單：%s', async (_, crews, visits, path) => {
    stubToday({ crews, visits })
    renderAgenda()
    await waitFor(() => expect(screen.getByRole('link', { name: '到場清單 ›' })).toHaveAttribute('href', path))
  })

  it('沒有工地要去就不出現到場清單', async () => {
    stubToday({ crews: [], visits: [visit(4, '11:00', '', { intakeId: 9, caseId: 0 })] })
    renderAgenda()
    await screen.findByRole('link', { name: /新客見面/ })
    expect(screen.queryByRole('link', { name: '到場清單 ›' })).toBeNull()
  })

  it('says when a crew got there, by its own tap or by looking over the site first', async () => {
    const takeOver = { at: '2026-12-23T00:20:00Z' }
    stubToday({
      crews: [
        crew(5, '木作', '2026-12-22', '2026-12-28', { arrivedAt: '2026-12-22T00:12:00Z', confirmedAt: '2026-12-20T00:00:00Z' }),
        crew(6, '水電', '2026-12-23', '2026-12-24', { arrivedAt: '2026-12-23T00:12:00Z', confirmedAt: '2026-12-20T00:00:00Z' }),
        crew(7, '泥作', '2026-12-23', '2026-12-24', { takeOver, confirmedAt: '2026-12-20T00:00:00Z' } as object),
      ],
    })
    renderAgenda()
    await screen.findByText('王宅・08:12 到工地')
    expect(rowTexts()).toEqual(['進場水電王宅・08:12 到工地›', '進場泥作王宅・08:20 到工地›', '施工木作王宅・師傅已確認›'])
  })

  it('says who comes when: visits by time, crews entering, crews at work, then deliveries', async () => {
    const calls = stubToday({
      visits: [visit(1, '15:00', '討論廚房配置', { place: '工作室' }), visit(2, '', '選材'), visit(3, '09:30', '丈量'), visit(4, '11:00', '', { intakeId: 9, caseName: '陳小姐', place: '板橋區文化路 1 號' })],
      crews: [crew(5, '木作', '2026-12-20', '2026-12-28'), crew(6, '水電', '2026-12-23', '2026-12-24', { crewName: '阿明', crewPhone: '0912-345-678', confirmedAt: '2026-12-20T00:00:00Z' })],
    })
    renderAgenda([caseWith([{ id: 7, item: '霧面灰地磚', vendor: '大同建材' }])])
    expect(await screen.findByRole('heading', { name: '今天 12/23（三）' })).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: '還有 3 件' }))
    expect(rowTexts().filter(Boolean)).toEqual(['09:30林宅 業主丈量›', '11:00陳小姐新客見面・板橋區文化路 1 號›', '15:00林宅 業主討論廚房配置・工作室›', '今天林宅 業主選材›', '進場水電・阿明王宅・師傅已確認›', '施工木作王宅›', '到貨霧面灰地磚王宅・大同建材›'])
    expect(screen.getByRole('link', { name: '撥打給阿明' })).toHaveAttribute('href', 'tel:0912345678')
    expect(screen.getByRole('link', { name: /^到貨/ })).toHaveAttribute('href', '/cases/1?tab=selections#material-orders')
    expect(screen.getByRole('link', { name: /^11:00/ })).toHaveAttribute('href', '/intakes?open=9')
    expect(screen.getAllByRole('link', { name: '準備這次要談的：林宅' })[0]).toHaveAttribute('href', '/cases/2/agenda?from=home')
    expect(calls).toHaveLength(3)
    expect(calls.flatMap((url) => url.split('?')[1] ?? []).sort()).toEqual(['from=2026-12-23&to=2026-12-23', 'from=2026-12-23&to=2027-01-05'])
    expect(screen.queryByText(/今天沒有/)).toBeNull()
  })

  it('never folds a visit, however many there are', async () => {
    stubToday({ visits: ['09:00', '10:00', '11:00', '13:00', '14:00', '15:00'].map((at, index) => visit(index, at, '丈量')), crews: [crew(5, '木作', '2026-12-23', '2026-12-28'), crew(6, '水電', '2026-12-23', '2026-12-28')] })
    renderAgenda()
    expect(await screen.findByRole('link', { name: /^15:00/ })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: '還有 2 件' })).toBeInTheDocument()
  })

  it('flags a crew that asked to reschedule and opens its card on the schedule', async () => {
    const reschedule = { requestedAt: '2026-12-22T10:00:00Z', by: '阿明', startsOn: '2026-12-28', endsOn: '2026-12-28', reason: '前一場延誤' }
    stubToday({ crews: [crew(1, '水電', '2026-12-23', '2026-12-23', { reschedule, agreedPay: 65000 })] })
    renderAgenda()
    expect(await screen.findByText('師傅要求改期，請到排程處理')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /水電/ })).toHaveAttribute('href', '/cases/1?tab=schedule#schedule-1')
  })

  it("hides crews that finished before today and marks today's completion", async () => {
    stubToday({ crews: [crew(1, '水電', '2026-12-21', '2026-12-28', { crewName: '阿明', doneAt: '2026-12-22T09:00:00Z' }), crew(2, '木作', '2026-12-21', '2026-12-28', { crewName: '阿華', doneAt: '2026-12-23T01:00:00Z' })] })
    renderAgenda()
    expect(await screen.findByText('已完工')).toBeInTheDocument()
    expect(screen.queryByText(/阿明/)).not.toBeInTheDocument()
  })

  it('leaves out crews whose case cannot work today and names those cases', async () => {
    const off = crew(2, '木作', '2026-12-21', '2026-12-28', { caseId: 2, caseName: '林宅', crewName: '阿華', offDays: [{ date: '2026-12-25', reason: '行憲紀念日' }] })
    stubToday({ crews: [off] }, '2026-12-25T02:00:00Z')
    renderAgenda()
    expect(await screen.findByText('今天不能施工：林宅（行憲紀念日）')).toBeInTheDocument()
    expect(screen.queryByText(/阿華/)).not.toBeInTheDocument()
    expect(screen.queryByText('今天沒有排行程')).toBeNull()
  })

  it('says the day is free only when everything was read, and never when a part failed', async () => {
    stubToday({})
    const { unmount } = renderAgenda()
    expect(await screen.findByText('今天沒有排行程')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^下一個約/ })).toBeNull()
    unmount()

    stubToday({ visits: new Error('壞了'), crews: [crew(1, '水電', '2026-12-23', '2026-12-23')] })
    renderAgenda()
    expect(await screen.findByRole('alert')).toHaveTextContent('今天的行程沒有讀完整。')
    expect(await screen.findByRole('link', { name: /水電/ })).toBeInTheDocument()
    expect(screen.queryByText('今天沒有排行程')).toBeNull()
    stubToday({ visits: [visit(1, '15:00', '選材')] })
    fireEvent.click(screen.getByRole('button', { name: '再試一次' }))
    expect(await screen.findByRole('link', { name: /^15:00/ })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('names the next visit on a day without one, new clients included', async () => {
    const later = visit(1, '09:00', '丈量', { startsOn: '2026-12-29' })
    const untimed = visit(2, '', '選材', { startsOn: '2026-12-24' })
    const newClient = visit(0, '10:00', '見面', { startsOn: '2026-12-24', intakeId: 9, caseId: 0, caseName: '林小姐' })
    stubToday({ visits: [untimed, newClient, later] })
    const quiet = renderAgenda([])
    expect(await screen.findByRole('link', { name: '下一個約 明天 10:00 見林小姐 ›' })).toHaveAttribute('href', '/intakes?open=9')
    expect(screen.getByText('今天沒有排行程')).toBeInTheDocument()
    expect(screen.queryByRole('listitem')).toBeNull()
    quiet.unmount()

    stubToday({ visits: [later], crews: [crew(5, '木作', '2026-12-20', '2026-12-28')] })
    const working = renderAgenda()
    expect(await screen.findByRole('link', { name: '下一個約 12/29（二） 09:00 林宅 業主丈量 ›' })).toHaveAttribute('href', '/cases/2?tab=visits')
    expect(screen.queryByText(/^今天沒有/)).toBeNull()
    working.unmount()

    stubToday({ visits: [visit(3, '15:00', '選材'), newClient] })
    renderAgenda()
    expect(await screen.findByRole('link', { name: /^15:00/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^下一個約/ })).toBeNull()
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
  })

  it('stays away for an account without cases or visits', async () => {
    const calls = stubToday({})
    renderAgenda([])
    await vi.waitFor(() => expect(calls).toHaveLength(3))
    expect(screen.queryByRole('region', { name: '今天的行程' })).toBeNull()
  })

  it('drops a visit the client was told will move and asks for a new time', async () => {
    stubToday({ visits: [visit(3, '15:00', '選材', { moving: true })] })
    renderAgenda()
    expect(await screen.findByRole('link', { name: '和林宅 業主約新時間（原本 12/23（三）） ›' })).toHaveAttribute('href', '/cases/2?tab=visits&visit=3')
    expect(screen.queryByRole('link', { name: /^15:00/ })).toBeNull()
    expect(screen.queryByRole('link', { name: /^下一個約/ })).toBeNull()
  })
})
