import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useRef } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CrewShiftInput, CrewShiftPlan, CrewShiftVisit, ShiftNoticeInput } from '../../api/types.ts'
import UnsavedEdits from '../UnsavedEdits.tsx'
import ShiftSheet from './ShiftSheet.tsx'

const today = '2026-12-21'
const dates = (startsOn: string, endsOn = startsOn) => ({ startsOn, endsOn })

function planned(id: number, trade: string, crewName: string, from: string, to: string, patch: Partial<CrewShiftVisit> = {}): CrewShiftVisit {
  return { id, trade, crewName, from: dates(from), to: dates(to), confirmed: false, alongside: false, asked: false, picked: true, clashes: [], overlaps: [], ...patch }
}

const carpenter = planned(2, '木作', '阿華', '2026-12-28', '2026-12-30', { confirmed: true, clashes: [{ caseId: 9, caseName: '林宅', days: ['2026-12-30'] }] })
const painter = planned(3, '油漆', '阿漆', '2027-01-04', '2027-01-06')
const electrician = planned(4, '水電', '阿電', '2026-12-24', '2026-12-28', { alongside: true, picked: false })
const plan: CrewShiftPlan = {
  version: 'v1',
  caseId: 1,
  caseName: '王宅',
  workdays: 2,
  moved: planned(1, '泥作', '阿明', '2026-12-24', '2026-12-28'),
  later: [electrician, carpenter, painter],
  appointments: [{ id: 5, title: '看木作', startsOn: '2026-12-29', startsAt: '14:00', now: { trade: '木作', startsOn: '2026-12-30', endsOn: '2026-12-30', working: false } }],
  deliveries: [{ id: 6, item: '板材', vendor: '永新', expectedOn: '2026-12-24', daysEarly: 4, now: { trade: '木作', startsOn: '2026-12-30', endsOn: '2026-12-30', working: false } }],
  workCalendar: { offWeekdays: [0], offDates: [{ date: '2026-12-25', reason: '行憲紀念日' }, { date: '2026-12-29', reason: '大樓停電' }] },
  finishOn: '2027-01-05',
  lastEndsOn: '2027-01-06',
}

function shiftedVisit({ id, trade, crewName, from, to }: CrewShiftVisit) {
  return { id, caseId: 1, caseName: '王宅', caseAddress: '', trade, crewName, ...to, note: '', confirmedAt: null, doneAt: null, reschedule: null, shareToken: id === 3 ? '' : `t${id}`, movedFrom: from, dateChange: id === 3 ? dates('2026-12-31') : from }
}

const json = (body: unknown, status = 200) => Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))

describe('ShiftSheet', () => {
  let previews: string[]
  let applied: CrewShiftInput[]
  let undone: unknown[]
  let conflict: boolean
  let recorded: ShiftNoticeInput[]
  let recordFails: boolean
  const onShifted = vi.fn()
  const onUndone = vi.fn()
  const onChanged = vi.fn()
  const onTold = vi.fn()
  const onClose = vi.fn()

  function Host() {
    const opener = useRef<HTMLElement | null>(null)
    return <ShiftSheet start={{ target: { visit: { id: 1, caseId: 1, caseName: '王宅' }, dates: dates('2026-12-28') }, onShifted, onUndone }} today={today} opener={opener} onChanged={onChanged} onTold={onTold} onClose={onClose} />
  }

  const show = () =>
    render(
      <MemoryRouter>
        <UnsavedEdits>
          <Host />
        </UnsavedEdits>
      </MemoryRouter>,
    )

  beforeEach(() => {
    previews = []
    applied = []
    undone = []
    conflict = false
    recorded = []
    recordFails = false
    onShifted.mockClear()
    onUndone.mockClear()
    onChanged.mockClear()
    onTold.mockClear()
    onClose.mockClear()
    vi.stubGlobal(
      'fetch',
      vi.fn((request: RequestInfo | URL, init?: RequestInit) => {
        const url = String(request)
        if (url.includes('/shift-undo')) {
          undone.push(JSON.parse(String(init?.body)))
          return json(null, 204)
        }
        if (url.endsWith('/cases/1/shift-notice')) {
          recorded.push(JSON.parse(String(init?.body)))
          return recordFails ? json({ error: 'internal', message: '伺服器忙線中' }, 500) : json(null, 204)
        }
        if (url.includes('/schedule/1/shift') && init?.method === 'POST') {
          const input = JSON.parse(String(init.body)) as CrewShiftInput
          applied.push(input)
          if (conflict) {
            return json({ error: 'wrong_state', message: '排程剛剛改過，日期都還沒改。請看過最新的內容再按一次' }, 409)
          }
          const visits = [plan.moved, ...plan.later.filter(({ id }) => input.picked.includes(id))].map(shiftedVisit)
          return json({
            caseId: 1,
            caseName: '王宅',
            key: 'k1',
            visits,
            finishChange: input.finishOn ? { id: 1, fromOn: plan.finishOn, toOn: input.finishOn, reason: input.finishReason } : null,
            appointments: plan.appointments,
            deliveries: plan.deliveries,
            sent: [],
            reason: input.reason,
            late: !input.finishOn,
          })
        }
        if (url.includes('/schedule/1/shift')) {
          const query = new URL(url, 'http://localhost').searchParams
          previews.push(query.get('picked') ?? 'all')
          const picked = query.get('picked')?.split(',').map(Number)
          return json({ ...plan, version: `v${previews.length}`, later: plan.later.map((visit) => (picked ? { ...visit, picked: picked.includes(visit.id), overlaps: visit.id === 2 && !picked.includes(2) ? ['泥作'] : [] } : visit)) })
        }
        if (url.endsWith('/schedule/3/link')) {
          return json({ token: 'fresh3', work: { items: [] } })
        }
        if (url.endsWith('/cases/1/progress-link')) {
          return json({ token: 'home1' })
        }
        if (url.endsWith('/cases/1/client-todos')) {
          return json([])
        }
        if (url.endsWith('/cases/1')) {
          return json({ id: 1, name: '王宅', clientName: '王先生', finishOn: plan.finishOn, workCalendar: plan.workCalendar })
        }
        if (url.endsWith('/cases/1/schedule')) {
          return json([plan.moved, carpenter, painter].map(shiftedVisit))
        }
        return json({})
      }),
    )
  })

  afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('shows every new date, who is double-booked and what no longer fits before changing anything', async () => {
    show()
    const sheet = within(await screen.findByRole('dialog', { name: '後面的一起順延' }))
    expect(await sheet.findByRole('region', { name: '先改這一組' })).toHaveTextContent('晚 2 個工作天')
    const after = within(sheet.getByRole('region', { name: '後面的' }))
    expect(after.getByRole('checkbox', { name: '木作・阿華' })).toBeChecked()
    expect(after.getByText('要重新確認')).toBeInTheDocument()
    expect(after.getByText(/^撞期：12\/30.* 也排在林宅$/)).toBeInTheDocument()
    expect(sheet.getByRole('checkbox', { name: '水電・阿電' })).not.toBeChecked()
    const misfits = sheet.getByRole('region', { name: '要另外改時間' })
    expect(misfits).toHaveTextContent('業主到場 12/29（二） 14:00：看木作木作改到 12/30（三）才進場')
    expect(misfits).toHaveTextContent('12/24（四）到貨：板材・永新木作改到 12/30（三）進場，早到 4 個工作天')
    expect(sheet.getByRole('button', { name: '改 3 組的日期' })).toBeEnabled()
    expect(applied).toEqual([])
  })

  it('leaves one out, says who is still there then, and keeps the finish date unless asked', async () => {
    show()
    fireEvent.click(await screen.findByRole('checkbox', { name: '木作・阿華' }))
    expect(await screen.findByText('進場時泥作還沒做完')).toBeInTheDocument()
    expect(previews.at(-1)).toBe('3')
    fireEvent.click(await screen.findByRole('button', { name: '改 2 組的日期' }))
    expect(await screen.findByText('✓ 王宅已改 2 組的日期')).toBeInTheDocument()
    expect(applied).toEqual([{ startsOn: '2026-12-28', endsOn: '2026-12-28', picked: [3], version: 'v2', finishOn: '', finishReason: '', reason: '泥作晚 2 個工作天，後面的工種一起順延', visit: null }])
    expect(onShifted).toHaveBeenCalledOnce()
    expect(onChanged).toHaveBeenCalledOnce()
    const list = within(screen.getByRole('region', { name: '通知名單' }))
    expect(list.getByText('完工日可能會晚，先說一聲比較好')).toBeInTheDocument()
    expect(list.getByText('還有 2 位沒傳')).toBeInTheDocument()
  })

  it('changes the finish date only with a reason, and then the client is on the list', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: '一起改完工日' }))
    expect(screen.getByLabelText('新的完工日')).toHaveValue('2027-01-06')
    const reason = screen.getByLabelText(/調整原因/)
    fireEvent.change(reason, { target: { value: ' ' } })
    fireEvent.click(screen.getByRole('button', { name: '改 3 組的日期' }))
    expect(await screen.findByText('請寫調整原因，會記進工期調整紀錄')).toBeInTheDocument()
    expect(applied).toEqual([])
    fireEvent.change(reason, { target: { value: '泥作多做兩天' } })
    fireEvent.click(screen.getByRole('button', { name: '改 3 組的日期' }))
    const list = within(await screen.findByRole('region', { name: '通知名單' }))
    expect(applied[0]).toMatchObject({ finishOn: '2027-01-06', finishReason: '泥作多做兩天' })
    expect(list.getByText('還有 4 位沒傳')).toBeInTheDocument()
    expect(list.getByText('預計完工改到 1/6（三）')).toBeInTheDocument()
  })

  it('asks before closing drops a typed reason, and closes at once otherwise', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: '一起改完工日' }))
    fireEvent.click(screen.getByRole('button', { name: '關閉' }))
    expect(onClose).toHaveBeenCalledOnce()
    fireEvent.change(screen.getByLabelText(/調整原因/), { target: { value: '泥作多做兩天' } })
    fireEvent.click(screen.getByRole('button', { name: '關閉' }))
    expect(onClose).toHaveBeenCalledOnce()
    fireEvent.click(within(screen.getByRole('alertdialog', { name: '還沒儲存' })).getByRole('button', { name: '不存' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('changes nothing after a conflict, says so and shows the plan again', async () => {
    conflict = true
    show()
    fireEvent.click(await screen.findByRole('button', { name: '改 3 組的日期' }))
    expect(await screen.findByText('排程剛剛改過，日期都還沒改。請看過最新的內容再按一次')).toBeInTheDocument()
    await waitFor(() => expect(previews).toEqual(['all', 'all']))
    expect(onShifted).not.toHaveBeenCalled()
    conflict = false
    await waitFor(() => expect(screen.getByRole('button', { name: '改 3 組的日期' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: '改 3 組的日期' }))
    expect(await screen.findByText('✓ 王宅已改 3 組的日期')).toBeInTheDocument()
    expect(applied.at(-1)?.version).toBe('v2')
  })

  it('ticks off each crew as it is told and remembers who is left; undo ends with the first message', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: '改 3 組的日期' }))
    const list = within(await screen.findByRole('region', { name: '通知名單' }))
    expect(screen.getByRole('button', { name: '復原' })).toBeInTheDocument()
    const first = await list.findByRole('link', { name: '傳 LINE給阿明' })
    expect(first).toHaveClass('button--line')
    expect(decodeURIComponent(first.getAttribute('href') ?? '')).toMatch(/12\/28（一）[\s\S]*\/s\/t1/)
    expect(list.getByRole('link', { name: '傳 LINE給阿華' })).not.toHaveClass('button--line')
    fireEvent.click(first)
    expect(list.getByText('✓ 已傳')).toBeInTheDocument()
    expect(list.getByText('還有 2 位沒傳')).toBeInTheDocument()
    expect(list.getByRole('link', { name: '傳 LINE給阿華' })).toHaveClass('button--line')
    expect(screen.queryByRole('button', { name: '復原' })).not.toBeInTheDocument()
    expect(recorded).toEqual([{ key: 'k1', sent: 'crew-阿明', done: false }])
    await waitFor(() => expect(onTold).toHaveBeenCalledOnce())
    fireEvent.click(list.getByRole('button', { name: '產生連結給阿漆' }))
    fireEvent.click(await list.findByRole('link', { name: '傳 LINE給阿漆' }))
    fireEvent.click(list.getByRole('link', { name: '傳 LINE給阿華' }))
    expect(list.getByText('都通知了')).toBeInTheDocument()
    expect(recorded.map(({ sent }) => sent)).toEqual(['crew-阿明', 'crew-阿漆', 'crew-阿華'])
    expect(Object.keys(localStorage)).toEqual([])
  })

  it('says when the server did not hear who was told, and closes the list only once it did', async () => {
    recordFails = true
    show()
    fireEvent.click(await screen.findByRole('button', { name: '改 3 組的日期' }))
    fireEvent.click(await screen.findByRole('link', { name: '傳 LINE給阿明' }))
    expect(await screen.findByText('「已傳」沒記到，下次打開還會列出來。')).toBeInTheDocument()
    expect(onTold).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '其他的不用傳' }))
    expect(await screen.findByText('伺服器忙線中')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    recordFails = false
    fireEvent.click(screen.getByRole('button', { name: '其他的不用傳' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(recorded.at(-1)).toEqual({ key: 'k1', sent: '', done: true })
    expect(onTold).toHaveBeenCalledOnce()
  })

  it('takes everything back with one tap', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: '改 3 組的日期' }))
    fireEvent.click(await screen.findByRole('button', { name: '復原' }))
    expect(await screen.findByText('✓ 已復原，日期都改回來了')).toBeInTheDocument()
    expect(onUndone).toHaveBeenCalledOnce()
    expect(undone).toEqual([{ key: 'k1' }])
    expect(onChanged).toHaveBeenCalledTimes(2)
  })

  it('says why dates jump, and explains an older date in the message to a crew', async () => {
    show()
    const after = within(await screen.findByRole('region', { name: '後面的' }))
    expect(after.getAllByText(/中間跳過/).map((why) => why.textContent)).toEqual(['中間跳過大樓停電 12/29'])
    fireEvent.click(screen.getByRole('button', { name: '改 3 組的日期' }))
    const list = within(await screen.findByRole('region', { name: '通知名單' }))
    expect(list.getAllByText(/是師傅最後知道的日期/).map((note) => note.textContent)).toEqual(['訊息寫原本 12/31，是師傅最後知道的日期'])
  })

  it('offers the client a message the designer can change, without counting it as left', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: '改 3 組的日期' }))
    const list = within(await screen.findByRole('region', { name: '通知名單' }))
    expect(list.getByText('還有 3 位沒傳')).toBeInTheDocument()
    fireEvent.click(list.getByRole('button', { name: '寫好訊息給業主' }))
    const message = await list.findByLabelText('給業主的訊息')
    expect((message as HTMLTextAreaElement).value).toContain('原本約 12/29（二） 14:00 的「看木作」要改時間')
    expect((message as HTMLTextAreaElement).value).toMatch(/\/s\/home1$/)
    fireEvent.change(message, { target: { value: '王先生您好，晚兩天' } })
    fireEvent.click(screen.getByRole('button', { name: '關閉' }))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '留下' }))
    const link = list.getByRole('link', { name: '傳 LINE給業主' })
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain('王先生您好，晚兩天')
    fireEvent.click(link)
    expect(list.getByText('還有 3 位沒傳')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '關閉' }))
    expect(onClose).toHaveBeenCalledOnce()
  })
})
