import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Activity } from '../api/types.ts'
import { useActivity } from '../lib/useActivity.ts'
import RecentActivity from './RecentActivity.tsx'

async function openCase(name: RegExp) {
  fireEvent.click(await screen.findByRole('button', { name }))
}

function Recent() {
  return <RecentActivity activities={useActivity().activities} />
}

describe('RecentActivity', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists client replies with rejection reasons and links to the right tab', async () => {
    const activities: Activity[] = [
      { kind: 'change_order_rejected', caseId: 3, caseName: '王宅', title: '#2 全熱交換器', by: '王先生', at: '2026-12-10T03:00:00Z', detail: '預算不足', nextTrade: null },
      { kind: 'client_request', caseId: 5, caseName: '陳宅', title: '想調整：主臥', by: '陳太太', at: '2026-12-09T05:00:00Z', detail: '加插座', nextTrade: null },
      { kind: 'client_request', caseId: 6, caseName: '何宅', title: '設計委託單的問題', by: '何小姐', at: '2026-12-09T04:00:00Z', detail: '分四期', nextTrade: null },
      { kind: 'selection_opinions', caseId: 8, caseName: '吳宅', title: '選材的意見', by: '太太、先生', at: '2026-12-09T03:30:00Z', detail: '', nextTrade: null },
      { kind: 'quote_confirmed', caseId: 4, caseName: '林宅', title: '第 1 版報價', by: '林小姐', at: '2026-12-09T03:00:00Z', detail: '', nextTrade: null, clientName: '林美玲' },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(activities), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )

    expect(await screen.findByText('王先生 退回了變更單 #2 全熱交換器')).toBeInTheDocument()
    expect(screen.getByText('原因：預算不足')).toBeInTheDocument()
    expect(screen.getByText('陳太太 提出 想調整：主臥').closest('a')).toHaveAttribute('href', '/cases/5?tab=changes')
    expect(screen.getByText('何小姐 提出 設計委託單的問題').closest('a')).toHaveAttribute('href', '/cases/6?tab=design-agreement')
    expect(screen.getByText('太太、先生 說了 選材的意見').closest('a')).toHaveAttribute('href', '/cases/8?tab=selections')
    expect(screen.getByText('說明：加插座')).toBeInTheDocument()
    expect(screen.getByText('林美玲（林小姐） 確認了 第 1 版報價').closest('a')).toHaveAttribute('href', '/cases/4?tab=quotes')
  })

  it('folds a case with several replies into one row that says the latest, and opens in place with each going to its own page', async () => {
    const reply = (kind: Activity['kind'], caseId: number, caseName: string, title: string, hour: string): Activity => ({ kind, caseId, caseName, title, by: '某人', at: `2026-12-10T${hour}:00:00Z`, detail: '', nextTrade: null })
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify([
      reply('crew_claim', 3, '王宅', '水電 NT$ 6,000', '09'),
      reply('quote_confirmed', 4, '林宅', '第 1 版報價', '08'),
      reply('crew_request', 3, '王宅', '矽利康', '07'),
      reply('change_order_rejected', 3, '王宅', '#2 冷氣', '06'),
      reply('meeting_confirmed', 3, '王宅', '廚房討論', '05'),
      { ...reply('crew_insurance', 0, '師傅意外險', '意外險到 2027/3/1', '04'), crewContactId: 8 },
      { ...reply('crew_insurance', 0, '師傅意外險', '意外險到 2027/5/1', '03'), crewContactId: 9 },
    ]), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )
    const row = await screen.findByRole('button', { name: /^王宅 4 則/ })
    expect(row).toHaveTextContent('某人 請款 水電 NT$ 6,000')
    const hrefs = () => screen.getAllByRole('link').map((link) => link.getAttribute('href'))
    expect(hrefs()).toEqual(['/cases/4?tab=quotes', '/crews/8', '/crews/9'])
    fireEvent.click(row)
    expect(hrefs()).toEqual(['/cases/3#crew-claims', '/cases/3#crew-requests', '/cases/3?tab=changes', '/cases/3?tab=meetings', '/cases/4?tab=quotes', '/crews/8', '/crews/9'])
  })

  it('shows a crew agreeing to the pay and links to the schedule', async () => {
    const activities: Activity[] = [
      { kind: 'crew_pay_ack', caseId: 3, caseName: '王宅', title: '水電工錢 NT$ 65,000', by: '阿明', at: '2026-12-10T03:00:00Z', detail: '', nextTrade: null },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(activities), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )
    expect((await screen.findByText('阿明 同意 水電工錢 NT$ 65,000')).closest('a')).toHaveAttribute('href', '/cases/3?tab=schedule')
  })

  it('shows a crew reporting labor days and links to the schedule', async () => {
    const activities: Activity[] = [
      { kind: 'crew_labor_day', caseId: 3, caseName: '王宅', title: '泥作出工 12/10 3 人', by: '阿土', at: '2026-12-10T09:00:00Z', detail: '加一個小工', nextTrade: null },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(activities), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )
    expect((await screen.findByText('阿土 回報 泥作出工 12/10 3 人')).closest('a')).toHaveAttribute('href', '/cases/3?tab=schedule')
    expect(screen.getByText('備註：加一個小工')).toBeInTheDocument()
  })

  it('marks only a waiting site issue as a warning and opens the issue list', async () => {
    const activities: Activity[] = [
      { kind: 'crew_issue', caseId: 3, caseName: '王宅', title: '水電現場問題', by: '阿明', at: '2026-12-10T09:00:00Z', detail: '停下來等你回覆：牆內漏水', nextTrade: null },
      { kind: 'crew_issue', caseId: 3, caseName: '王宅', title: '木作現場問題', by: '阿德', at: '2026-12-10T08:00:00Z', detail: '門洞少 3 公分', nextTrade: null },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(activities), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )
    expect(await screen.findByText('阿明 回報 水電現場問題')).toHaveClass('text-danger')
    await openCase(/^王宅 2 則/)
    const waiting = screen.getByText('阿明 回報 水電現場問題').closest('a')
    expect(waiting).toHaveAttribute('href', '/cases/3?tab=schedule#crew-issues')
    expect(waiting?.querySelector('.text-danger')).not.toBeNull()
    expect(screen.getByText('停下來等你回覆：牆內漏水')).toBeInTheDocument()
    expect(screen.getByText('阿德 回報 木作現場問題').closest('a')?.querySelector('.text-danger')).toBeNull()
  })

  it('shows the client signing the handover and a crew filling insurance', async () => {
    const activities: Activity[] = [
      { kind: 'handover_signed', caseId: 3, caseName: '王宅', title: '交屋清單', by: '王太太', at: '2026-12-10T09:00:00Z', detail: '', nextTrade: null },
      { kind: 'settlement_signed', caseId: 4, caseName: '李宅', title: '結算單 第 1 版', by: '李先生', at: '2026-12-10T08:00:00Z', detail: '', nextTrade: null },
      { kind: 'crew_insurance', caseId: 0, caseName: '師傅意外險', title: '意外險到 2027/3/1', by: '阿土', at: '2026-12-09T09:00:00Z', detail: '新國泰', nextTrade: null, crewContactId: 9 },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(activities), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )
    expect((await screen.findByText('王太太 簽收了 交屋清單')).closest('a')).toHaveAttribute('href', '/cases/3?tab=punch')
    expect(screen.getByText('李先生 確認了 結算單 第 1 版').closest('a')).toHaveAttribute('href', '/cases/4/settlement')
    expect(screen.getByText('阿土 填了 意外險到 2027/3/1').closest('a')).toHaveAttribute('href', '/crews/9')
  })

  it('lets the designer accept a client appointment change from home and reply on LINE', async () => {
    const appointment = {
      id: 8, caseId: 3, caseName: '王宅', createdAt: '', startsOn: '2026-12-19', startsAt: '09:30', title: '選材', place: '', note: '', agreed: false,
      reply: { status: 'reschedule' as const, by: '王太太', at: '2026-12-10T03:00:00Z', startsOn: '2026-12-22', startsAt: '', message: '那天要上班' },
    }
    const activities: Activity[] = [
      { kind: 'appointment_reschedule', caseId: 3, caseName: '王宅', title: '選材改到 12/22', by: '王太太', at: '2026-12-10T03:00:00Z', detail: '那天要上班', nextTrade: null, appointment },
      { kind: 'appointment_ok', caseId: 3, caseName: '王宅', title: '丈量 12/18', by: '王太太', at: '2026-12-09T03:00:00Z', detail: '', nextTrade: null },
    ]
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        calls.push(`${init?.method ?? 'GET'} ${String(input)}`)
        const body = String(input).endsWith('/accept') ? { ...appointment, startsOn: '2026-12-22', reply: null } : activities
        return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )
    await openCase(/^王宅 2 則/)
    const change = screen.getByText('王太太 想把 選材改到 12/22')
    expect(change).toHaveClass('text-danger')
    expect(change.closest('a')).toHaveAttribute('href', '/cases/3?tab=visits')
    expect(screen.getByText('留言：那天要上班')).toBeInTheDocument()
    expect(screen.getByText('王太太 回覆可以到 丈量 12/18')).not.toHaveClass('text-danger')
    const pending = decodeURIComponent((await screen.findByRole('link', { name: 'LINE 回覆業主' })).getAttribute('href')?.split('text=')[1] ?? '')
    expect(pending).toContain('收到您想把「王宅」的選材改到 12/22（二）')

    fireEvent.click(screen.getByRole('button', { name: '改成這個時間' }))
    expect(await screen.findByText('已改到 12/22（二） 09:30')).toBeInTheDocument()
    expect(calls).toContain('POST /api/appointments/8/reschedule/accept')
    const done = decodeURIComponent(screen.getByRole('link', { name: 'LINE 告訴業主已改好' }).getAttribute('href')?.split('text=')[1] ?? '')
    expect(done).toBe('王太太您好，「王宅」的選材已改到 12/22（二） 09:30，到時見！')
  })

  it('shows the newer time when the client asked again after the page was opened', async () => {
    const asked = (at: string, startsAt: string) => ({
      id: 8, caseId: 3, caseName: '王宅', createdAt: '', startsOn: '2026-12-19', startsAt: '09:30', title: '選材', place: '', note: '', agreed: false,
      reply: { status: 'reschedule' as const, by: '王太太', at, startsOn: '2026-12-22', startsAt, message: '' },
    })
    const activities: Activity[] = [
      { kind: 'appointment_reschedule', caseId: 3, caseName: '王宅', title: '選材改到 12/22 10:00', by: '王太太', at: '2026-12-10T03:00:00Z', detail: '', nextTrade: null, appointment: asked('2026-12-10T03:00:00Z', '10:00') },
    ]
    const seen: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
        if (url.endsWith('/accept')) {
          seen.push(JSON.parse(String(init?.body)))
          return seen.length === 1 ? json({ error: 'content_changed', message: '業主剛改了想要的時間，這次沒有存。看過新的再決定' }, 409) : json({ ...asked('', ''), startsOn: '2026-12-22', startsAt: '16:30', reply: null })
        }
        return json(url.endsWith('/cases/3/appointments') ? { appointments: [asked('2026-12-10T04:00:00Z', '16:30')], progressToken: '' } : activities)
      }),
    )
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '改成這個時間' }))
    expect(await screen.findByText('業主 王太太 已請求改到 12/22（二） 16:30')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('業主剛改了想要的時間')

    fireEvent.click(screen.getByRole('button', { name: '改成這個時間' }))
    expect(await screen.findByText('已改到 12/22（二） 16:30')).toBeInTheDocument()
    expect(seen).toEqual([
      { startsOn: '2026-12-22', startsAt: '10:00' },
      { startsOn: '2026-12-22', startsAt: '16:30' },
    ])
  })

  it('shows a client transfer report linking to the billing tab', async () => {
    const activities: Activity[] = [
      { kind: 'transfer_reported', caseId: 7, caseName: '陳宅', title: '第 1 期 NT$ 30,000（末五碼 12345）', by: '陳先生', at: '2026-12-10T03:00:00Z', detail: '太太帳戶', nextTrade: null },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(activities), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )
    expect((await screen.findByText('陳先生 回報已匯款 第 1 期 NT$ 30,000（末五碼 12345）')).closest('a')).toHaveAttribute('href', '/cases/7?tab=payments')
    expect(screen.getByText('備註：太太帳戶')).toBeInTheDocument()
  })

  it('shows crew statement replies linking to the crew contact', async () => {
    const activities: Activity[] = [
      { kind: 'crew_statement_reply', caseId: 0, caseName: '師傅對帳單', title: '對帳有疑問：尾款少算 500', by: '阿明', at: '2026-12-10T03:00:00Z', detail: '', nextTrade: null, crewContactId: 3 },
      { kind: 'crew_statement_reply', caseId: 0, caseName: '師傅對帳單', title: '對帳無誤', by: '老李', at: '2026-12-09T03:00:00Z', detail: '', nextTrade: null, crewContactId: 4 },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(activities), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )
    const question = await screen.findByText('阿明 對帳有疑問：尾款少算 500')
    expect(question).toHaveClass('text-danger')
    expect(question.closest('a')).toHaveAttribute('href', '/crews/3')
    const ok = screen.getByText('老李 對帳無誤')
    expect(ok).not.toHaveClass('text-danger')
    expect(ok.closest('a')).toHaveAttribute('href', '/crews/4')
  })

  it('offers a LINE notice to the next trade after a crew reports done', async () => {
    const activities: Activity[] = [
      {
        kind: 'crew_done',
        caseId: 3,
        caseName: '王宅',
        title: '水電完工',
        by: '阿德',
        at: '2026-12-10T03:00:00Z',
        detail: '',
        nextTrade: { assignmentId: 9, trade: '木作', crewName: '阿明', startsOn: '2026-12-12', doneTrade: '水電', doneOn: '2026-12-10' },
      },
      { kind: 'crew_done', caseId: 3, caseName: '王宅', title: '油漆完工', by: '小林', at: '2026-12-09T03:00:00Z', detail: '', nextTrade: null },
    ]
    const requests: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        requests.push(`${init?.method ?? 'GET'} ${String(input)}`)
        const body = String(input).endsWith('/link') ? { token: 'crew-token' } : activities
        return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )

    await openCase(/^王宅 2 則/)
    const notify = await screen.findByRole('button', { name: '通知下一個工種：木作' })
    expect(screen.getAllByRole('button', { name: /通知下一個工種/ })).toHaveLength(1)
    fireEvent.click(notify)
    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(requests).toContain('POST /api/schedule/9/link')
    expect(screen.getByText('傳給下一個工種：木作（阿明）')).toBeInTheDocument()
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain(
      `阿明師傅您好，王宅的水電已完工（12/10），您的木作可以照 12/12 進場，詳情請看連結：${window.location.origin}/s/crew-token`,
    )
    expect(screen.queryAllByRole('button', { name: /通知下一個工種/ })).toHaveLength(0)
  })

  it('shows a crew finishing leftover items with their note', async () => {
    const activities: Activity[] = [
      { kind: 'crew_leftover_done', caseId: 3, caseName: '王宅', title: '水電補完 2 項', by: '阿德', at: '2026-12-11T03:00:00Z', detail: '插座補好了', nextTrade: null },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(activities), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )

    expect((await screen.findByText('阿德 回報 水電補完 2 項')).closest('a')).toHaveAttribute('href', '/cases/3?tab=schedule')
    expect(screen.getByText('說明：插座補好了')).toBeInTheDocument()
  })

  it('shows a crew reporting rework done', async () => {
    const activities: Activity[] = [
      { kind: 'crew_rework_done', caseId: 3, caseName: '王宅', title: '水電補做完成', by: '阿德', at: '2026-12-11T03:00:00Z', detail: '門檻已重新收邊', nextTrade: null },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(activities), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )

    expect((await screen.findByText('阿德 回報 水電補做完成')).closest('a')).toHaveAttribute('href', '/cases/3?tab=schedule')
    expect(screen.getByText('說明：門檻已重新收邊')).toBeInTheDocument()
  })

  it('links a prospect intake reply to the intake list', async () => {
    const activities: Activity[] = [
      { kind: 'intake_submitted', caseId: 0, caseName: '新客需求調查', title: '修改了需求調查', by: '王小姐', at: '2026-12-10T03:00:00Z', detail: '', nextTrade: null, intakeId: 7 },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(activities), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )
    expect((await screen.findByText('王小姐 修改了需求調查')).closest('a')).toHaveAttribute('href', '/intakes?open=7')
  })

  it('shows a client finishing a designer task with the reply, linking to the case', async () => {
    const activities: Activity[] = [
      { kind: 'client_todo_done', caseId: 3, caseName: '王宅', title: '請挑選浴室磁磚花色', by: '王太太', at: '2026-12-10T03:00:00Z', detail: '選 B 款', nextTrade: null },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(activities), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )
    expect((await screen.findByText('王太太 完成了 請挑選浴室磁磚花色')).closest('a')).toHaveAttribute('href', '/cases/3#case-todos')
    expect(screen.getByText('留言：選 B 款')).toBeInTheDocument()
    expect(screen.queryByText(/張照片/)).toBeNull()
  })

  it('counts the photos a client attached when finishing a task', async () => {
    const activities: Activity[] = [
      { kind: 'client_todo_done', caseId: 3, caseName: '王宅', title: '請挑選浴室磁磚花色', by: '王太太', at: '2026-12-10T03:00:00Z', detail: '', nextTrade: null, photoCount: 2 },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(activities), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )
    expect(await screen.findByText('附 2 張照片')).toBeInTheDocument()
    expect(screen.queryByText(/留言/)).toBeNull()
  })

  it('shows which items the client disliked, with the comment, as something to act on', async () => {
    const activities: Activity[] = [
      { kind: 'selections_rejected', caseId: 3, caseName: '王宅', title: '客廳 地板', by: '王太太', at: '2026-12-10T03:00:00Z', detail: '客廳 地板：都太深了', nextTrade: null },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(activities), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )
    const title = await screen.findByText('王太太 都不喜歡 客廳 地板')
    expect(title).toHaveClass('text-danger')
    expect(title.closest('a')).toHaveAttribute('href', '/cases/3?tab=selections')
    expect(screen.getByText('留言：客廳 地板：都太深了')).toBeInTheDocument()
  })

  it('shows an answer the client took back as something to act on', async () => {
    const activities: Activity[] = [
      { kind: 'selection_taken_back', caseId: 3, caseName: '王宅', title: '客廳 地板的確認（淺橡木色）', by: '王太太', at: '2026-12-10T03:00:00Z', detail: '', nextTrade: null },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(activities), { headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter>
        <Recent />
      </MemoryRouter>,
    )
    const title = await screen.findByText('王太太 收回了 客廳 地板的確認（淺橡木色）')
    expect(title).toHaveClass('text-danger')
    expect(title.closest('a')).toHaveAttribute('href', '/cases/3?tab=selections')
  })
})
