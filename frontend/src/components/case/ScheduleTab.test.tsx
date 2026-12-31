import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Link, MemoryRouter, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, Crew } from '../../api/types.ts'
import ScheduleTab from './ScheduleTab.tsx'
import { todayInTaipei } from '../../lib/format.ts'
import { heldServer } from '../../test/heldServer.ts'
import { findRowMenu, openRowMenu } from '../../test/rowMenu.ts'
import { addDays } from '../../lib/dateText.ts'
import { typeCrew, typeTrade } from '../../test/crewForm.ts'

vi.mock('./ClientAppointments.tsx', () => ({ default: () => null }))
vi.mock('./lazyMoveIn.ts', () => ({ MoveInCard: () => null }))

const caseData = { id: 7, name: '陳宅', summary: {} } as Case
const crews: Crew[] = [{ name: '阿明', trade: '水電', phone: '0912-345-678', lastSeen: '2026-12-11' }]

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function Address() {
  const { pathname, search } = useLocation()
  return <output data-testid="address">{pathname + search}</output>
}

function wageForm(crew: string) {
  const card = screen.getByRole('button', { name: new RegExp(`^更多：.*${crew}`) }).closest('li') as HTMLElement
  fireEvent.click(within(card).getByRole('link', { name: '記工資' }))
  const { pathname, searchParams } = new URL(screen.getByTestId('address').textContent ?? '', 'http://localhost')
  expect(pathname).toBe('/cases/7')
  return Object.fromEntries(searchParams)
}

async function openReminders() {
  fireEvent.click(within(await screen.findByRole('region', { name: '工地要處理的事' })).getAllByRole('button')[0])
}

describe('ScheduleTab', () => {
  afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('shows who is on site first, then who comes next, and keeps finished crews with their photos in one line', async () => {
    const today = todayInTaipei()
    const base = { caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', crewPhone: '', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null }
    const doneAt = `${addDays(today, -8)}T08:00:00Z`
    const visits = [
      { ...base, id: 1, trade: '拆除', crewName: '阿忠', startsOn: addDays(today, -9), endsOn: addDays(today, -8), doneAt, doneConfirmedAt: doneAt, photoIds: [5, 6] },
      { ...base, id: 2, trade: '水電', crewName: '阿明', startsOn: today, endsOn: today },
      { ...base, id: 3, trade: '木作', crewName: '阿華', startsOn: addDays(today, 1), endsOn: addDays(today, 2) },
    ]
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/cases/7/schedule') ? visits : []))))
    render(<ScheduleTab caseData={caseData} />, { wrapper: MemoryRouter })
    await screen.findByRole('heading', { name: '今天在場' })
    expect(screen.getAllByRole('heading', { level: 3 }).map(({ textContent }) => textContent)).toEqual(['今天在場 ', '接著來 1 組・木作 明天進場', '做完了1 組・2 張照片 ▾'])
    expect(screen.queryByRole('button', { name: /^拆除・阿忠/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^做完了/ }))
    fireEvent.click(screen.getByRole('button', { name: /^拆除・阿忠/ }))
    fireEvent.click(screen.getByRole('button', { name: '取消確認' }))
    expect(screen.getByRole('button', { name: /^做完了/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('marks each folded crew that nobody asked to confirm, says it once while every card is open, and still takes a phone confirmation per crew', async () => {
    const today = todayInTaipei()
    const base = { caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', crewPhone: '', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, agreedPay: 30000 }
    const visits = ['水電', '泥作', '木作', '油漆'].map((trade, index) => ({ ...base, id: index + 1, trade, crewName: `阿${trade}`, startsOn: addDays(today, index + 1), endsOn: addDays(today, index + 1) }))
    const crewReadiness = visits.map(({ id, trade, startsOn }) => ({ assignmentId: id, trade, crewName: '', startsOn, gaps: [{ kind: 'crew', sent: false }] }))
    const open = async (listed: typeof visits) => {
      vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/cases/7/schedule') ? listed : []))))
      const page = render(<ScheduleTab caseData={{ ...caseData, summary: { crewReadiness } } as unknown as Case} />, { wrapper: MemoryRouter })
      await screen.findByRole('heading', { name: /^接著來/ })
      return page
    }
    const { unmount } = await open(visits)
    expect(screen.getAllByText('還沒請')).toHaveLength(4)
    expect(screen.queryByText(/還沒請師傅確認進場|缺 \d+ 項/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^油漆・阿油漆/ }))
    expect(screen.getByRole('button', { name: '阿油漆電話確認了' })).toBeInTheDocument()
    expect(screen.getAllByText(/還沒(請師傅)?確認進場/)).toHaveLength(1)
    unmount()

    await open(visits.slice(0, 3))
    expect(screen.getAllByText(/還沒請師傅確認進場/)).toHaveLength(1)
    expect(screen.getAllByText(/還沒在連結同意工錢/)).toHaveLength(1)
    expect(screen.queryByText('還沒記意外險到期日')).toBeNull()
    const names = screen.getByText('阿水電、阿泥作、阿木作')
    expect(names).not.toBeVisible()
    fireEvent.click(screen.getByText('3 位未提供意外險'))
    expect(names).toBeVisible()
    expect(screen.getAllByRole('button', { name: /電話確認了$/ })).toHaveLength(3)
  })

  it('says the site cannot work today and how many days are done, as home does', async () => {
    const today = todayInTaipei()
    const base = { caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', crewPhone: '', note: '', confirmedAt: '2026-01-01T00:00:00Z', confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null }
    const visits = [{ ...base, id: 2, trade: '拆除', crewName: '阿忠', startsOn: addDays(today, -4), endsOn: addDays(today, 1) }]
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/cases/7/schedule') ? visits : []))))
    render(<ScheduleTab caseData={{ ...caseData, workCalendar: { offWeekdays: [], offDates: [{ date: today, reason: '行憲紀念日' }] } }} />, { wrapper: MemoryRouter })
    expect(await screen.findByRole('heading', { name: '今天不能施工 行憲紀念日' })).toBeInTheDocument()
    expect(screen.queryByText(/今天在場|今天沒有人在場/)).toBeNull()
    expect(screen.getByText('已做 4 天，共 5 天')).toBeInTheDocument()
  })

  it('counts crews that have not answered once, without a second total', async () => {
    const today = todayInTaipei()
    const base = { caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', crewPhone: '', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null }
    const visits = [
      { ...base, id: 2, trade: '拆除', crewName: '阿忠', startsOn: addDays(today, 1), endsOn: addDays(today, 1) },
      { ...base, id: 3, trade: '水電', crewName: '阿明', startsOn: addDays(today, 2), endsOn: addDays(today, 2) },
    ]
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/cases/7/schedule') ? visits : []))))
    render(<ScheduleTab caseData={caseData} />, { wrapper: MemoryRouter })
    const [line] = within(await screen.findByRole('region', { name: '工地要處理的事' })).getAllByRole('button')
    expect(line.textContent).toMatch(/^2 組師傅還沒回覆/)
    expect(line.textContent).not.toMatch(/共 \d+ 件/)
  })

  it('warns about expired accident insurance and copies the crew roster for the building office', async () => {
    const base = { caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', crewPhone: '', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null }
    const expired = { ...base, id: 4, trade: '水電', crewName: '阿明', crewPhone: '0912-345-678', startsOn: '2099-12-14', endsOn: '2099-12-16', insurance: { contactId: 3, expiresOn: '2099-12-15', note: '富邦產險', phone: '' } }
    const unknown = { ...base, id: 5, trade: '木作', crewName: '阿華', startsOn: '2099-12-18', endsOn: '2099-12-18' }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/schedule') ? [expired, unknown] : []))),
    )
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    render(
      <MemoryRouter>
        <ScheduleTab caseData={{ ...caseData, address: '台北市信義路 99 號' }} />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('link', { name: '意外險 12/15（二）到期，排程到 12/16（三） ›' })).toHaveAttribute('href', '/crews/3')
    expect(screen.getByText('還沒記意外險到期日')).toBeInTheDocument()
    expect(screen.getByText('1 位未提供意外險：阿華')).toBeInTheDocument()
    await openReminders()
    expect(screen.getByRole('link', { name: '更新意外險：水電・阿明' })).toHaveAttribute('href', '/crews/3')
    fireEvent.click(screen.getByRole('button', { name: '複製施工人員名冊' }))
    await screen.findByRole('button', { name: '已複製名冊' })
    const copied = (writeText.mock.calls[0] as unknown as string[])[0]
    expect(copied.split('\n').slice(0, 5)).toEqual(['施工人員名冊', '案名：陳宅', '案場：台北市信義路 99 號', '施工期間：12/14（一）～12/18（五）', expect.stringMatching(/^製表日期：\d{4}\/\d+\/\d+$/)])
    expect(copied.split('\n').slice(5)).toEqual([
      '1. 阿明（水電）',
      '   電話：0912-345-678',
      '   施工日期：12/14（一）～12/16（三）',
      '   意外險到期：2099/12/15（富邦產險）',
      '2. 阿華（木作）',
      '   電話：未提供',
      '   施工日期：12/18（五）',
      '   意外險：未提供',
    ])
  })

  it('asks trade and crew by tapping and fills the phone in by itself', async () => {
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({}, 201))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/crews') ? crews : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    await screen.findByText(/還沒有排程/)
    fireEvent.click(screen.getByRole('button', { name: '排工班' }))
    fireEvent.click(await screen.findByRole('button', { name: '水電' }))
    fireEvent.click(await screen.findByRole('button', { name: /^阿明/ }))
    expect(screen.getByLabelText('師傅電話（選填）')).toHaveValue('0912-345-678')

    fireEvent.click(screen.getByRole('button', { name: '加入排程' }))
    await vi.waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toMatchObject({ trade: '水電', crewName: '阿明', crewPhone: '0912-345-678' })
  })

  it('opens the form with the day picked on the board', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([]))))
    render(
      <MemoryRouter initialEntries={['/cases/7?tab=schedule&add=crew&on=2027-03-09&until=2027-03-11']}>
        <ScheduleTab caseData={caseData} />
        <Address />
      </MemoryRouter>,
    )
    expect(await screen.findByLabelText('進場日')).toHaveValue('2027-03-09')
    expect(screen.getByLabelText('完成日（選填）')).toHaveValue('2027-03-11')
    expect(screen.queryByText(/先把/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    fireEvent.click(screen.getByRole('button', { name: '排工班' }))
    typeTrade('水電')
    expect(screen.getByLabelText('進場日')).not.toHaveValue('2027-03-09')
  })

  it('shows who comes when first and opens the form from the next step link', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([]))))
    render(
      <MemoryRouter initialEntries={['/cases/7?tab=schedule']}>
        <Link to="/cases/7?tab=schedule&add=crew">下一步</Link>
        <ScheduleTab caseData={caseData} />
        <Address />
      </MemoryRouter>,
    )
    await screen.findByText(/還沒有排程/)
    expect(screen.queryByRole('group', { name: '排工班' })).toBeNull()
    fireEvent.click(screen.getByRole('link', { name: '下一步' }))
    expect(await screen.findByRole('group', { name: '排工班' })).toBeInTheDocument()
    expect(screen.getByTestId('address')).toHaveTextContent('/cases/7?tab=schedule')
    expect(screen.queryByRole('button', { name: '排工班' })).toBeNull()
  })

  it('defaults the start date to the next working day of the case', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([]))))
    const today = todayInTaipei()
    const offDates = [
      { date: today, reason: '社區不施工' },
      { date: addDays(today, 1), reason: '停工' },
    ]
    const withCalendar = { ...caseData, workCalendar: { offWeekdays: [], offDates } } as Case
    render(
      <MemoryRouter>
        <ScheduleTab caseData={withCalendar} />
      </MemoryRouter>,
    )
    await screen.findByText(/還沒有排程/)

    fireEvent.click(screen.getByRole('button', { name: '排工班' }))
    typeTrade('水電')
    expect(screen.getByLabelText('進場日')).toHaveValue(addDays(today, 2))
    expect(screen.queryByText(/不能施工的日子/)).toBeNull()
  })

  it('warns, without blocking, when the dates cover non-working days and counts working days', async () => {
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({}, 201))
        }
        return Promise.resolve(jsonResponse([]))
      }),
    )
    const withCalendar = { ...caseData, workCalendar: { offWeekdays: [0], offDates: [{ date: '2026-12-25', reason: '行憲紀念日' }] } } as Case
    render(
      <MemoryRouter>
        <ScheduleTab caseData={withCalendar} />
      </MemoryRouter>,
    )
    await screen.findByText(/還沒有排程/)
    fireEvent.click(screen.getByRole('button', { name: '排工班' }))
    typeTrade('泥作')
    fireEvent.change(screen.getByLabelText('進場日'), { target: { value: '2026-12-22' } })
    expect(screen.queryByText(/不能施工的日子/)).toBeNull()
    fireEvent.change(screen.getByLabelText('完成日（選填）'), { target: { value: '2026-12-28' } })

    expect(screen.getByText('共 5 個可施工日')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('這段期間有不能施工的日子：12/25（五）行憲紀念日、12/27（日）。仍可儲存')
    fireEvent.click(screen.getByRole('button', { name: '加入排程' }))
    await vi.waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toMatchObject({ trade: '泥作', startsOn: '2026-12-22', endsOn: '2026-12-28' })
  })

  it('fills name, trade and phone from the crew directory', async () => {
    const posted: unknown[] = []
    const contacts = [{ id: 3, name: '小林', trades: ['木作', '油漆'], phone: '0933-111-222', lineId: '', note: '', aliases: [], lastWorkedOn: '', caseCount: 0 }]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({}, 201))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/crew-contacts') ? contacts : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '排工班' }))
    fireEvent.click(await screen.findByRole('button', { name: '油漆' }))
    fireEvent.click(await screen.findByRole('button', { name: /^小林/ }))
    expect(screen.getByText('0933-111-222')).toBeInTheDocument()
    expect(screen.getByLabelText('師傅電話（選填）')).toHaveValue('0933-111-222')

    fireEvent.click(screen.getByRole('button', { name: '加入排程' }))
    await vi.waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toMatchObject({ trade: '油漆', crewName: '小林', crewPhone: '0933-111-222' })
  })

  it('keeps hinting scheduled crews missing from the directory until added or dismissed', async () => {
    const created: unknown[] = []
    const dismissedPosts: unknown[] = []
    let contacts = [{ id: 3, name: '小林', trades: ['木作'], phone: '0933-111-222', lineId: '', note: '', aliases: ['林師傅'], lastWorkedOn: '', caseCount: 0 }]
    let dismissed = ['大同建材']
    const assignments = [
      { id: 1, caseId: 7, trade: '水電', crewName: '阿忠', crewPhone: '', startsOn: '2026-12-20', endsOn: '2026-12-21', note: '', photoIds: [], unfinished: [] },
      { id: 2, caseId: 7, trade: '冷氣', crewName: ' 阿忠 ', crewPhone: '0912-345-678', startsOn: '2026-12-22', endsOn: '2026-12-22', note: '', photoIds: [], unfinished: [] },
      { id: 3, caseId: 7, trade: '木作', crewName: '林師傅', crewPhone: '', startsOn: '2026-12-23', endsOn: '2026-12-24', note: '', photoIds: [], unfinished: [] },
      { id: 4, caseId: 7, trade: '玻璃', crewName: '大同建材', crewPhone: '', startsOn: '2026-12-25', endsOn: '2026-12-25', note: '', photoIds: [], unfinished: [] },
      { id: 5, caseId: 7, trade: '油漆', crewName: '阿彬', crewPhone: '', startsOn: '2026-12-26', endsOn: '2026-12-26', note: '', photoIds: [], unfinished: [] },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST' && url.endsWith('/crew-contacts')) {
          const body = JSON.parse(String(init.body))
          created.push(body)
          const contact = { ...body, id: 8, lastWorkedOn: '', caseCount: 0 }
          contacts = [...contacts, contact]
          return Promise.resolve(jsonResponse(contact, 201))
        }
        if (init?.method === 'POST' && url.endsWith('/crew-name-dismissals')) {
          const body = JSON.parse(String(init.body))
          dismissedPosts.push(body)
          dismissed = [...dismissed, body.name]
          return Promise.resolve(new Response(null, { status: 204 }))
        }
        if (url.endsWith('/crew-contacts')) {
          return Promise.resolve(jsonResponse(contacts))
        }
        if (url.endsWith('/crew-name-dismissals')) {
          return Promise.resolve(jsonResponse(dismissed))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/cases/7/schedule') ? assignments : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    await openReminders()
    const hints = await screen.findByRole('list', { name: '還沒在師傅通訊錄' })
    await vi.waitFor(() => expect(hints.querySelectorAll('li')).toHaveLength(2))
    expect(hints.textContent).toContain('阿忠 水電、冷氣・0912-345-678')
    expect(hints.textContent).toContain('阿彬 油漆')
    expect(hints.textContent).not.toContain('林師傅')
    expect(hints.textContent).not.toContain('大同建材')

    fireEvent.click(screen.getByRole('button', { name: '把阿忠加入師傅通訊錄' }))
    expect(await screen.findByText('已把阿忠加入師傅通訊錄')).toBeTruthy()
    expect(created).toEqual([{ name: '阿忠', trades: ['水電', '冷氣'], phone: '0912-345-678', lineId: '', note: '', aliases: [] }])
    expect(screen.getByRole('link', { name: '看資料 ›' })).toHaveAttribute('href', '/crews/8')
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: '把阿忠加入師傅通訊錄' })).toBeNull())

    fireEvent.click(screen.getByRole('button', { name: '阿彬不用加入師傅通訊錄' }))
    await vi.waitFor(() => expect(screen.queryByRole('list', { name: '還沒在師傅通訊錄' })).toBeNull())
    expect(dismissedPosts).toEqual([{ name: '阿彬' }])
  })

  it('keeps a name dismissed when the earlier list answers late', async () => {
    const visit = { id: 1, caseId: 7, trade: '水電', crewName: '阿忠', crewPhone: '', startsOn: '2026-12-20', endsOn: '2026-12-21', note: '', photoIds: [], unfinished: [] }
    const api = heldServer({
      'GET /cases/7/schedule': { body: [visit, { ...visit, id: 2, crewName: '阿彬' }] },
      'GET /crew-name-dismissals': { body: ['阿彬'] },
      'POST /crew-name-dismissals': { body: {} },
      'GET ': { body: [] },
    })
    const release = api.hold('GET /crew-name-dismissals')
    render(<ScheduleTab caseData={caseData} />, { wrapper: MemoryRouter })
    await openReminders()
    fireEvent.click(await screen.findByRole('button', { name: '阿忠不用加入師傅通訊錄' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: '阿忠不用加入師傅通訊錄' })).toBeNull())
    release()
    await waitFor(() => expect(screen.queryByRole('button', { name: '阿彬不用加入師傅通訊錄' })).toBeNull())
    expect(screen.queryByRole('button', { name: '阿忠不用加入師傅通訊錄' })).toBeNull()
  })

  it('warns when the crew is already booked elsewhere on those days', async () => {
    const elsewhere = { id: 9, caseId: 2, caseName: '林辦公室', caseAddress: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2026-12-11', endsOn: '2026-12-13', note: '' }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/schedule?from=')) {
          return Promise.resolve(jsonResponse([elsewhere]))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/crews') ? crews : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    await screen.findByText(/還沒有排程/)
    fireEvent.click(screen.getByRole('button', { name: '排工班' }))
    typeTrade('水電')
    fireEvent.change(screen.getByLabelText('進場日'), { target: { value: '2026-12-12' } })
    expect(screen.queryByRole('status')).toBeNull()
    typeCrew('阿明')
    expect((await screen.findByRole('status')).textContent).toContain('阿明這段時間也排在：林辦公室')
    typeCrew('阿華')
    await vi.waitFor(() => expect(screen.queryByRole('status')).toBeNull())
  })

  it('shows on the visit itself that the crew also works elsewhere on those days', async () => {
    const booked = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2099-12-14', endsOn: '2099-12-16', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null }
    const elsewhere = { ...booked, id: 9, caseId: 2, caseName: '林辦公室', startsOn: '2099-12-16', endsOn: '2099-12-17' }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        return Promise.resolve(jsonResponse(url.includes('/schedule?from=') ? [booked, elsewhere] : url.endsWith('/cases/7/schedule') ? [booked] : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('撞期：12/16（三）也排在林辦公室')).toBeInTheDocument()
  })

  it('lets the designer take the dates a crew asked for and reply on LINE', async () => {
    const reschedule = { requestedAt: '2026-12-09T10:00:00Z', by: '阿明', startsOn: '2026-12-18', endsOn: '2026-12-20', reason: '前一場延誤' }
    const pending = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2099-12-14', endsOn: '2099-12-16', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule }
    const moved = { ...pending, startsOn: '2026-12-18', endsOn: '2026-12-20', reschedule: null }
    const elsewhere = { ...moved, id: 9, caseId: 2, caseName: '林辦公室', startsOn: '2026-12-19', endsOn: '2026-12-19' }
    const posted: string[] = []
    const scheduleQueries: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          posted.push(url)
          return Promise.resolve(jsonResponse(url.endsWith('/link') ? { token: 'crewtoken' } : moved))
        }
        if (url.endsWith('/crews')) {
          return Promise.resolve(jsonResponse(crews))
        }
        if (url.endsWith('/crew-contacts') || url.endsWith('/keys') || url.endsWith('/shift-notices')) {
          return Promise.resolve(jsonResponse([]))
        }
        if (url.includes('/schedule?from=')) {
          scheduleQueries.push(url)
          return Promise.resolve(jsonResponse([pending, elsewhere]))
        }
        return Promise.resolve(jsonResponse(posted.length > 0 ? [moved] : [pending]))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    const request = await screen.findByRole('region', { name: '師傅要求改期' })
    expect(request).toHaveTextContent('12/18（五）～12/20（日）')
    expect(request).toHaveTextContent('原因：前一場延誤')
    expect(await screen.findByRole('alert')).toHaveTextContent('撞期：阿明新日期也排在 林辦公室 12/19（六）')
    expect(screen.getByRole('alert')).not.toHaveTextContent('陳宅')
    expect(scheduleQueries[0]).toContain('from=2026-12-18&to=2026-12-20')
    expect(screen.getByRole('button', { name: '維持原日期' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '改成師傅提的日期' }))
    await vi.waitFor(() => expect(posted).toEqual(['/api/schedule/4/reschedule/accept', '/api/schedule/4/link']))
    await vi.waitFor(() => expect(screen.queryByRole('region', { name: '師傅要求改期' })).toBeNull())
    expect(screen.getByText('已改日期，回覆師傅')).toBeInTheDocument()
    const line = decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')
    expect(line).toContain('阿明師傅您好，好，改到 12/18（五）～12/20（日），請再按連結確認')
    expect(line).toContain('/s/crewtoken')
    expect(screen.queryByRole('button', { name: '傳給師傅' })).toBeNull()
  })

  it('shows the dates the crew asked for since, instead of taking dates the designer did not see', async () => {
    const asked = (startsOn: string, endsOn: string) => ({ id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2099-12-14', endsOn: '2099-12-16', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: { requestedAt: '2026-12-09T10:00:00Z', by: '阿明', startsOn, endsOn, reason: '前一場延誤' } })
    const seen: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          seen.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({ error: 'content_changed', message: '師傅剛改了想要的日期，這次沒有存。看過新的再決定' }, 409))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/cases/7/schedule') ? [seen.length > 0 ? asked('2099-12-23', '2099-12-24') : asked('2099-12-17', '2099-12-18')] : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('region', { name: '師傅要求改期' })).toHaveTextContent('12/17（四）～12/18（五）')
    fireEvent.click(screen.getByRole('button', { name: '改成師傅提的日期' }))
    await vi.waitFor(() => expect(screen.getByRole('region', { name: '師傅要求改期' })).toHaveTextContent('12/23（三）～12/24（四）'))
    expect(screen.getByText('師傅剛改了想要的日期，這次沒有存。看過新的再決定')).toBeInTheDocument()
    expect(seen).toEqual([{ startsOn: '2099-12-17', endsOn: '2099-12-18' }])
  })

  it('moves an ask for days nobody can work to the next working days', async () => {
    const reschedule = { requestedAt: '2026-12-09T10:00:00Z', by: '阿明', startsOn: '2099-12-20', endsOn: '2099-12-20', reason: '前一場延誤' }
    const pending = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2099-12-14', endsOn: '2099-12-15', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule }
    const moved = { ...pending, startsOn: '2099-12-21', endsOn: '2099-12-22', reschedule: null }
    const saved: { url: string; body: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'PUT') {
          saved.push({ url, body: JSON.parse(String(init.body)) })
          return Promise.resolve(jsonResponse(moved))
        }
        if (init?.method === 'POST') {
          return Promise.resolve(jsonResponse({ token: 'crewtoken' }))
        }
        if (url.endsWith('/crews')) {
          return Promise.resolve(jsonResponse(crews))
        }
        if (url.endsWith('/crew-contacts') || url.endsWith('/keys') || url.endsWith('/shift-notices') || url.includes('/schedule?from=')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse(saved.length > 0 ? [moved] : [pending]))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={{ ...caseData, workCalendar: { offWeekdays: [0], offDates: [] } }} />
      </MemoryRouter>,
    )
    const request = await screen.findByRole('region', { name: '師傅要求改期' })
    expect(request).toHaveTextContent('這幾天都不能施工，最近可以進場的是 12/21（一）。')
    expect(screen.queryByRole('button', { name: '改成師傅提的日期' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '改到 12/21（一）～12/22（二）' }))
    await vi.waitFor(() => expect(saved).toEqual([{ url: '/api/schedule/4', body: expect.objectContaining({ startsOn: '2099-12-21', endsOn: '2099-12-22', crewName: '阿明', answersReschedule: { startsOn: '2099-12-20', endsOn: '2099-12-20' } }) }]))
    const line = decodeURIComponent((await screen.findByRole('link', { name: '傳到 LINE' })).getAttribute('href') ?? '')
    expect(line).toContain('好，改到 12/21（一）～12/22（二）')
  })

  it('replies with the kept dates when the designer dismisses a reschedule', async () => {
    const reschedule = { requestedAt: '2026-12-09T10:00:00Z', by: '阿明', startsOn: '2099-12-18', endsOn: '2099-12-20', reason: '前一場延誤' }
    const pending = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2099-12-14', endsOn: '2099-12-16', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule }
    const kept = { ...pending, reschedule: null }
    const posted: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          posted.push(url)
          return Promise.resolve(jsonResponse(url.endsWith('/link') ? { token: 'crewtoken' } : kept))
        }
        if (url.endsWith('/crews')) {
          return Promise.resolve(jsonResponse(crews))
        }
        if (url.endsWith('/crew-contacts') || url.endsWith('/keys') || url.endsWith('/shift-notices')) {
          return Promise.resolve(jsonResponse([]))
        }
        if (url.includes('/schedule?from=')) {
          return Promise.resolve(jsonResponse([pending]))
        }
        return Promise.resolve(jsonResponse(posted.length > 0 ? [kept] : [pending]))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    await screen.findByRole('region', { name: '師傅要求改期' })
    fireEvent.click(screen.getByRole('button', { name: '維持原日期' }))
    await vi.waitFor(() => expect(posted).toEqual(['/api/schedule/4/reschedule/dismiss', '/api/schedule/4/link']))
    expect(await screen.findByText('已維持原日期，回覆師傅')).toBeInTheDocument()
    const line = decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')
    expect(line).toContain('阿明師傅您好，抱歉這次維持原日期 12/14（一）～12/16（三）')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  function visitWithReports() {
    return { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '磁磚', crewName: '阿強', crewPhone: '0912-345-678', startsOn: '2099-12-28', endsOn: '2099-12-28', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, agreedPay: 65000, dayRate: null, claimedPay: 20000, laborDays: [], photoItems: [{ id: 1, name: '防水層', photoIds: [9], waived: false }] }
  }

  function renderVisit(contacts: object[] = []) {
    const calls: { method: string; body: Record<string, unknown> }[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'PUT' || init?.method === 'DELETE') {
        calls.push({ method: init.method, body: init.body ? JSON.parse(String(init.body)) : {} })
        return Promise.resolve(init.method === 'DELETE' ? new Response(null, { status: 204 }) : jsonResponse({ ...visitWithReports(), shareToken: '' }))
      }
      if (url.endsWith('/leftover-visits/call-off')) {
        calls.push({ method: 'POST', body: JSON.parse(String(init?.body)) })
        return Promise.resolve(jsonResponse({ coming: [], calledOff: [] }))
      }
      return Promise.resolve(jsonResponse(url.endsWith('/schedule') ? [visitWithReports()] : url.endsWith('/crew-contacts') ? contacts : []))
    }))
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    return calls
  }

  async function chooseFromMenu(name: string) {
    fireEvent.click(await screen.findByRole('button', { name: /^更多/ }))
    fireEvent.click(screen.getByRole('menuitem', { name }))
  }

  it('says what is lost before deleting a visit', async () => {
    const calls = renderVisit()
    await chooseFromMenu('刪除')
    const asked = screen.getByRole('alertdialog', { name: '刪除磁磚・阿強 的排程' })
    expect(asked).toHaveFocus()
    expect(asked).toHaveTextContent('師傅手上的進場連結會失效，他在連結回報的內容也會一起刪除，包括請款 NT$ 20,000。已經記成支出的不會刪。只是不用他再來，請改選「不用再進場」，這些都會留著。拍照清單的照片會留在案件。')
    fireEvent.click(within(asked).getByRole('button', { name: '不刪除' }))
    expect(screen.getByRole('button', { name: /^更多/ })).toHaveFocus()
    expect(calls).toEqual([])
    await chooseFromMenu('刪除')
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    await vi.waitFor(() => expect(calls.map((call) => call.method)).toEqual(['DELETE']))
  })

  it('calls a visit off from its menu without deleting it', async () => {
    const calls = renderVisit()
    await chooseFromMenu('不用再進場')
    await vi.waitFor(() => expect(calls).toEqual([{ method: 'POST', body: { visitIds: [4] } }]))
  })

  async function renameCrew(name: string) {
    await chooseFromMenu('改期、編輯')
    const form = screen.getByRole('button', { name: '儲存' }).closest('form')!
    typeCrew(name, form)
    return within(form)
  }

  it('leaves the phone and pay of the previous crew behind when another one takes over', async () => {
    const calls = renderVisit()
    const form = await renameCrew('阿忠')
    expect(form.getByRole('group', { name: '換師傅' })).toHaveTextContent('換掉阿強：他手上的連結會停用')
    expect(form.getByLabelText('師傅電話（選填）')).toHaveValue('')
    expect(form.getByLabelText('議定工錢（選填，NT$）')).toHaveValue('')
    fireEvent.click(form.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toMatchObject({ crewName: '阿忠', crewPhone: '', agreedPay: null })
    expect(calls[0].body.sameCrew).toBeUndefined()
  })

  it('carries the pay over only when the designer says so', async () => {
    const calls = renderVisit()
    const form = await renameCrew('阿忠')
    fireEvent.click(form.getByRole('button', { name: '一樣的工錢' }))
    fireEvent.click(form.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(calls[0]?.body).toMatchObject({ crewName: '阿忠', crewPhone: '', agreedPay: 65000 }))
  })

  it.each([
    ['the designer says so', [], true],
    ['the directory knows both names', [{ id: 1, name: '阿強', aliases: ['強師傅'], trades: ['磁磚'], phone: '', lineId: '', note: '' }], false],
  ])('keeps everything for the same crew under a new name when %s', async (_name, contacts, tick) => {
    const calls = renderVisit(contacts)
    await screen.findAllByText(/阿強/)
    const form = await renameCrew('強師傅')
    if (tick) {
      fireEvent.click(form.getByRole('checkbox', { name: '同一個人，只是改名字' }))
    }
    fireEvent.click(form.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(calls[0]?.body).toMatchObject({ crewName: '強師傅', crewPhone: '0912-345-678', agreedPay: 65000, sameCrew: true }))
  })

  it('offers the LINE text with the old and new date after moving a confirmed visit and says who has not seen it', async () => {
    const confirmed = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '磁磚', crewName: '阿強', crewPhone: '', startsOn: '2099-12-28', endsOn: '2099-12-28', note: '', confirmedAt: '2026-12-01T02:00:00Z', confirmedBy: '阿強', datesSeenAt: '2026-12-01T02:00:00Z', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, agreedPay: null }
    const moved = { ...confirmed, startsOn: '2099-12-22', endsOn: '2099-12-22', confirmedAt: null, confirmedBy: '', datesSeenAt: null, dateChange: { startsOn: '2099-12-28', endsOn: '2099-12-28' } }
    let saved: object = confirmed
    const undone: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/shift-undo')) {
          undone.push(JSON.parse(String(init?.body)))
          saved = confirmed
          return Promise.resolve(new Response(null, { status: 204 }))
        }
        if (init?.method === 'PUT') {
          saved = moved
          return Promise.resolve(jsonResponse({ ...moved, shareToken: 'tok', undoKey: 'u4' }))
        }
        if (url.endsWith('/link-states')) {
          return Promise.resolve(jsonResponse([{ kind: 'crew', targetId: 4, firstOpenedAt: '2026-12-01T02:00:00Z', lastOpenedAt: '2026-12-01T02:00:00Z', openCount: 1 }]))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/schedule') ? [saved] : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: /^更多/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: '改期、編輯' }))
    const form = screen.getByRole('button', { name: '儲存' }).closest('form')!
    fireEvent.change(within(form).getByLabelText('進場日'), { target: { value: '2099-12-22' } })
    fireEvent.change(within(form).getByLabelText('完成日（選填）'), { target: { value: '2099-12-22' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('日期改了，告訴師傅')).toBeInTheDocument()
    const message = decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')
    expect(message).toContain('進場日期改了：原本 12/28（一），改成 12/22（二）。')
    expect(message).toContain('/s/tok')
    expect(await screen.findByText('日期改成 12/22，師傅還沒看過新日期')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '改回原本日期' }))
    await waitFor(() => expect(undone).toEqual([{ key: 'u4' }]))
    expect(await screen.findByText('12/28（一）')).toBeInTheDocument()
    expect(screen.queryByText('日期改了，告訴師傅')).toBeNull()
    expect(screen.queryByText(/已讀/)).toBeNull()
  })

  describe('content the crew has not seen', () => {
    const seen = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿強', crewPhone: '', startsOn: '2099-12-28', endsOn: '2099-12-28', note: '', standards: ['管線走牆'], confirmedAt: '2026-12-01T02:00:00Z', confirmedBy: '阿強', datesSeenAt: '2026-12-01T02:00:00Z', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, agreedPay: null }
    const contentChange = { standards: { before: ['管線走牆', '先放樣'], after: ['管線走牆'] }, note: { before: '', after: '先做主臥' } }
    const drawingUpdates = [{ groupId: 1, documentId: 9, title: '配電圖', version: 2, updatedAt: '2026-12-22T02:00:00Z', contentType: 'application/pdf', assignmentId: 4, trade: '水電', crewName: '阿強', startsOn: '2099-12-28', state: 'waiting', changes: [{ version: 2, updatedAt: '2026-12-22T02:00:00Z', note: '插座右移' }] }]
    const drawingGap = { assignmentId: 4, trade: '水電', crewName: '阿強', startsOn: '2099-12-28', late: false, gaps: [{ kind: 'drawing_update', id: 9, names: ['配電圖 第 2 版'] }] }

    function showSchedule(first: object, afterSaving: object = first, readiness: object[] = []) {
      let rows = first
      vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input)
          if (init?.method === 'PUT') {
            rows = afterSaving
            return Promise.resolve(jsonResponse({ ...afterSaving, shareToken: 'tok' }))
          }
          if (init?.method === 'POST') {
            return Promise.resolve(jsonResponse({ token: 'tok', work: { items: [] }, drawings: [] }))
          }
          return Promise.resolve(jsonResponse(url.endsWith('/schedule') ? [rows] : url.endsWith('/crew-readiness') ? readiness : []))
        }),
      )
      render(
        <MemoryRouter>
          <ScheduleTab caseData={caseData} />
        </MemoryRouter>,
      )
    }

    const lineText = () => decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')

    it('offers one LINE text naming what changed right after saving, and keeps saying it is unseen', async () => {
      showSchedule(seen, { ...seen, contentChange })
      fireEvent.click(await screen.findByRole('button', { name: /^更多/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: '改期、編輯' }))
      fireEvent.click(screen.getByRole('button', { name: '儲存' }))
      expect(await screen.findByText('施工要求、設計師交代改了，告訴師傅')).toBeInTheDocument()
      expect(lineText()).toContain('・施工要求：拿掉「先放樣」')
      expect(lineText()).toContain('・設計師交代：「先做主臥」')
      expect(await screen.findByText('改了施工要求、設計師交代，師傅還沒看過')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /^傳給師傅/ })).toBeNull()
    })

    it('puts dates, drawings and content in one line and one text, not next to the drawing gap', async () => {
      showSchedule({ ...seen, confirmedAt: null, confirmedBy: '', datesSeenAt: null, dateChange: { startsOn: '2099-12-22', endsOn: '2099-12-22' }, contentChange, drawingUpdates }, undefined, [drawingGap])
      expect(await screen.findByText('日期改成 12/28，也改了施工要求、設計師交代、圖面，師傅還沒看過')).toBeInTheDocument()
      expect(screen.queryByText(/配電圖 第 2 版/)).toBeNull()
      expect(screen.queryByText(/還沒看過新日期/)).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: /^傳給師傅：日期改成/ }))
      expect(await screen.findByText('日期、施工要求、設計師交代、圖面改了，告訴師傅')).toBeInTheDocument()
      expect(lineText()).toContain('進場日期改了：原本 12/22')
      expect(lineText()).toContain('也改了施工要求、設計師交代、圖面，舊圖請不要再照著做。')
      expect(lineText()).not.toContain('・')
    })

    it('says when the crew saw it once they opened the link', async () => {
      showSchedule({ ...seen, contentSeenAt: '2026-12-10T06:05:00Z' })
      expect(await screen.findByText('師傅 12/10 14:05 看過修改的內容')).toBeInTheDocument()
      expect(screen.queryByText(/師傅還沒看過/)).toBeNull()
    })
  })

  it('offers to notify the next trade on a row the crew reported done', async () => {
    const base = { caseId: 7, caseName: '王宅', caseAddress: '', siteRules: '', crewPhone: '', note: '', confirmedAt: null, confirmedBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null }
    const plumbing = {
      ...base,
      id: 4,
      trade: '水電',
      crewName: '阿德',
      startsOn: '2026-12-08',
      endsOn: '2026-12-10',
      doneAt: '2026-12-10T03:00:00Z',
      doneBy: '阿德',
      nextTrade: { assignmentId: 5, trade: '木作', crewName: '', startsOn: '2026-12-12', doneTrade: '水電', doneOn: '2026-12-10' },
    }
    const carpentry = { ...base, id: 5, trade: '木作', crewName: '', startsOn: '2026-12-12', endsOn: '2026-12-16', doneAt: null, doneBy: '', nextTrade: null }
    const posted: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          posted.push(url)
          return Promise.resolve(jsonResponse({ token: 'nexttoken' }))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/7/schedule') ? [plumbing, carpentry] : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '通知下一個工種：木作' }))
    await vi.waitFor(() => expect(posted).toEqual(['/api/schedule/5/link']))
    expect(await screen.findByText('傳給下一個工種：木作')).toBeInTheDocument()
    const line = decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')
    expect(line).toContain('師傅您好，王宅的水電已完工（12/10），您的木作可以照 12/12 進場，詳情請看連結：')
    expect(line).toContain('/s/nexttoken')
    expect(screen.queryAllByRole('button', { name: /通知下一個工種/ })).toHaveLength(0)
  })

  it('shows which work items the crew left unfinished on a done row', async () => {
    const assignment = { id: 4, caseId: 7, caseName: '王宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿德', crewPhone: '', startsOn: '2026-12-08', endsOn: '2026-12-10', note: '', confirmedAt: null, confirmedBy: '', doneAt: '2026-12-10T03:00:00Z', doneBy: '阿德', doneNote: '', unfinished: [{ key: 'quote:3:1', name: '浴室排水', changeOrderNumber: 0 }], photoIds: [], reschedule: null, nextTrade: null }
    const finished = { ...assignment, id: 5, trade: '木作', unfinished: [] }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/7/schedule') ? [assignment, finished] : []))))
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    const reports = await screen.findAllByRole('region', { name: '完工回報' })
    expect(reports).toHaveLength(1)
    expect(reports[0]).toHaveTextContent('完工回報：1 項未完成浴室排水')
  })

  it('lets the designer mark a leftover item as done', async () => {
    const leftover = [
      { key: 'quote:3:1', name: '浴室排水', changeOrderNumber: 0 },
      { key: 'change_order:9:0', name: '廚房加迴路', changeOrderNumber: 2 },
    ]
    const assignment = { id: 4, caseId: 7, caseName: '王宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿德', crewPhone: '', startsOn: '2026-12-08', endsOn: '2026-12-10', note: '', confirmedAt: null, confirmedBy: '', doneAt: '2026-12-10T03:00:00Z', doneBy: '阿德', doneNote: '', unfinished: leftover, photoIds: [], reschedule: null, nextTrade: null }
    const posted: { url: string; body: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push({ url: String(input), body: JSON.parse(String(init.body)) })
          return Promise.resolve(jsonResponse({ ...assignment, unfinished: leftover.slice(1) }))
        }
        const schedule = posted.length > 0 ? [{ ...assignment, unfinished: leftover.slice(1) }] : [assignment]
        return Promise.resolve(jsonResponse(String(input).endsWith('/7/schedule') ? schedule : []))
      }),
    )
    const onChanged = vi.fn()
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} onChanged={onChanged} />
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: '浴室排水改為已完成' }))
    await vi.waitFor(() => expect(screen.getByRole('region', { name: '完工回報' })).toHaveTextContent('完工回報：1 項未完成廚房加迴路'))
    expect(posted).toEqual([{ url: '/api/schedule/4/unfinished/resolve', body: { itemKeys: ['quote:3:1'] } }])
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('saves the agreed pay and shows it against what the crew claimed', async () => {
    const posted: unknown[] = []
    const base = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2026-12-08', endsOn: '2026-12-10', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null }
    const schedule = [
      { ...base, agreedPay: 65000, claimedPay: 30000 },
      { ...base, id: 5, trade: '木作', agreedPay: 50000, claimedPay: 52000 },
      { ...base, id: 6, trade: '油漆', agreedPay: null, claimedPay: 8000 },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({}, 201))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/7/schedule') ? schedule : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('議定工錢 NT$ 65,000・師傅已請 NT$ 30,000・還可請 NT$ 35,000')).toBeInTheDocument()
    expect(screen.getByText(/超過 NT\$ 2,000/)).toHaveClass('notice--warning')
    expect(screen.getAllByText(/議定工錢 NT/)).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: '排工班' }))
    typeTrade('泥作')
    const pay = screen.getByLabelText(/^議定工錢/)
    fireEvent.change(pay, { target: { value: '-5' } })
    expect(screen.getByRole('button', { name: '加入排程' })).toBeDisabled()
    fireEvent.change(pay, { target: { value: '65,000' } })
    fireEvent.click(screen.getByRole('button', { name: '加入排程' }))
    await vi.waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toMatchObject({ trade: '泥作', agreedPay: 65000 })
  })

  it('scrolls to the schedule row named in the link from the home list', async () => {
    const base = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '泥作', crewName: '阿土', crewPhone: '', startsOn: '2026-11-20', endsOn: '2026-11-22', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, agreedPay: null, dayRate: 2500, claimedPay: 0, laborDays: [] }
    const schedule = [base, { ...base, id: 5, trade: '油漆', crewName: '小陳' }]
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/7/schedule') ? schedule : []))))
    const scrolled: Element[] = []
    const originalScroll = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this)
    }
    try {
      render(
        <MemoryRouter initialEntries={['/cases/7?tab=schedule#schedule-5']}>
          <ScheduleTab caseData={caseData} />
        </MemoryRouter>,
      )
      await screen.findByText('・小陳')
      await vi.waitFor(() => expect(scrolled.map((element) => element.id)).toEqual(['schedule-5']))
    } finally {
      Element.prototype.scrollIntoView = originalScroll
    }
  })

  it('opens the visit on its pay when sent here to change it', async () => {
    const visit = { id: 5, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2026-11-20', endsOn: '2026-11-22', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, agreedPay: 88000, claimedPay: 0 }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/7/schedule') ? [visit] : []))))
    render(
      <MemoryRouter initialEntries={[{ pathname: '/cases/7', search: '?tab=schedule', hash: '#schedule-5', state: { edit: 'pay' } }]}>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    const pay = await screen.findByLabelText(/^議定工錢/)
    expect(pay).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.queryByLabelText(/^議定工錢/)).toBeNull()
  })

  it('saves a day-rate schedule and lets the designer fix or delete reported labor days', async () => {
    const calls: { method: string; url: string; body: unknown }[] = []
    const base = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '泥作', crewName: '阿土', crewPhone: '', startsOn: '2026-12-08', endsOn: '2026-12-20', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null }
    const laborDays = [
      { workOn: '2026-12-10', workers: 3, note: '貼磚', reportedBy: '阿土', reportedAt: '2026-12-10T09:00:00Z', correctedAt: null },
      { workOn: '2026-12-09', workers: 2, note: '', reportedBy: '', reportedAt: '2026-12-09T09:00:00Z', correctedAt: null },
    ]
    const schedule = [{ ...base, agreedPay: null, dayRate: 2500, claimedPay: 5000, laborDays }]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        if (method !== 'GET') {
          calls.push({ method, url: String(input), body: init?.body ? JSON.parse(String(init.body)) : null })
          return Promise.resolve(jsonResponse(schedule[0], method === 'POST' ? 201 : 200))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/7/schedule') ? schedule : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
        <Address />
      </MemoryRouter>,
    )
    expect(await screen.findByText('點工 每工 NT$ 2,500・出工 2 天・共 5 工・應付 NT$ 12,500・師傅已請 NT$ 5,000')).toBeInTheDocument()
    expect(screen.getByText('阿土回報')).toBeInTheDocument()
    expect(screen.getByText('設計師補登')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /補填工錢|填工錢/ })).not.toBeInTheDocument()
    expect(wageForm('阿土')).toEqual({ tab: 'expenses', payee: '阿土', trade: '泥作', amount: '7500', note: '點工 5 工 × 每工 NT$ 2,500，已扣師傅請款 NT$ 5,000' })

    fireEvent.click(screen.getByRole('button', { name: '改 12/10 出工' }))
    fireEvent.change(screen.getByLabelText('出工人數'), { target: { value: '21' } })
    expect(screen.getByRole('button', { name: '儲存' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('出工人數'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toEqual({ method: 'PUT', url: '/api/schedule/4/labor-days/2026-12-10', body: { workers: 2, note: '貼磚' } })
    fireEvent.click(screen.getByRole('button', { name: '刪除 12/9 出工' }))
    expect(calls).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    await vi.waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[1]).toMatchObject({ method: 'DELETE', url: '/api/schedule/4/labor-days/2026-12-09' })

    fireEvent.click(screen.getByRole('button', { name: '排工班' }))
    typeTrade('拆除')
    fireEvent.click(screen.getByRole('button', { name: '點工（每工單價）' }))
    fireEvent.change(screen.getByLabelText(/^每工單價/), { target: { value: '200000' } })
    expect(screen.getByRole('button', { name: '加入排程' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/^每工單價/), { target: { value: '2,800' } })
    fireEvent.click(screen.getByRole('button', { name: '加入排程' }))
    await vi.waitFor(() => expect(calls).toHaveLength(3))
    expect(calls[2].body).toMatchObject({ trade: '拆除', agreedPay: null, dayRate: 2800 })
  })

  it('prefills 記工資 with the lump sum left after the crew claims', async () => {
    const base = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '木作', crewName: '阿華', crewPhone: '', startsOn: '2026-12-08', endsOn: '2026-12-20', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, dayRate: null }
    const schedule = [
      { ...base, agreedPay: 65000, claimedPay: 20000 },
      { ...base, id: 5, crewName: '阿明', agreedPay: 30000, claimedPay: 30000 },
    ]
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/7/schedule') ? schedule : []))))
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
        <Address />
      </MemoryRouter>,
    )
    await findRowMenu('阿華')
    expect(wageForm('阿華')).toEqual({ tab: 'expenses', payee: '阿華', trade: '木作', amount: '45000', note: '包工 議定 NT$ 65,000，已扣師傅請款 NT$ 20,000' })
    expect(within(openRowMenu({ about: '阿明' })).getByRole('menuitem', { name: '記工資' })).toBeInTheDocument()
  })

  it('puts paying first once the pay is agreed and the work is confirmed done, sending again moves into the menu', async () => {
    const done = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '木作', crewName: '阿華', crewPhone: '0912-000-111', startsOn: todayInTaipei(), endsOn: todayInTaipei(), note: '', confirmedAt: '2026-12-01T00:00:00Z', confirmedBy: '阿華', doneAt: '2026-12-02T00:00:00Z', doneConfirmedAt: '2026-12-03T00:00:00Z', doneBy: '阿華', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, dayRate: null, agreedPay: 65000, claimedPay: 0, payAck: { at: '2026-12-01T00:00:00Z', by: '阿華', amount: 65000 } }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/7/schedule') ? [done] : []))))
    render(
      <MemoryRouter initialEntries={['/cases/7?tab=schedule#schedule-4']}>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('link', { name: '記工資' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '撥打' })).toHaveAttribute('href', 'tel:0912000111')
    expect(screen.queryByRole('button', { name: '傳給師傅' })).toBeNull()
    expect(within(openRowMenu()).getByRole('menuitem', { name: '傳給師傅' })).toBeInTheDocument()
  })

  it('leaves one primary button while the work waits to be confirmed, and asks for the pay only afterwards', async () => {
    let visit = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '木作', crewName: '阿華', crewPhone: '0912-000-111', startsOn: todayInTaipei(), endsOn: todayInTaipei(), note: '', confirmedAt: '2026-12-01T00:00:00Z', confirmedBy: '阿華', doneAt: '2026-12-02T00:00:00Z', doneConfirmedAt: null as string | null, doneBy: '阿華', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, dayRate: null, agreedPay: null as number | null, claimedPay: 0 }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'PUT' && url.endsWith('/done-confirmed')) {
          visit = { ...visit, doneConfirmedAt: '2026-12-03T00:00:00Z' }
          return Promise.resolve(jsonResponse({ ...visit, crewMemo: '' }))
        }
        if (init?.method === 'PUT' && url.endsWith('/agreed-pay')) {
          visit = { ...visit, agreedPay: JSON.parse(String(init.body)).agreedPay }
          return Promise.resolve(jsonResponse({ ...visit, shareToken: '' }))
        }
        if (url.endsWith('/link')) {
          return Promise.resolve(jsonResponse({ token: 'crewtoken', work: { items: [] } }))
        }
        if (url.includes('/crew-last-pay')) {
          return Promise.resolve(jsonResponse({ last: { trade: '木作', amount: 65000, caseName: '王宅', startsOn: '2026-11-03' } }))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/7/schedule') ? [visit] : []))
      }),
    )
    const { container } = render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    const primaries = () => [...container.querySelectorAll('.visit .button--primary')].map((button) => button.textContent)
    await screen.findByRole('button', { name: '確認完工' })
    expect(primaries()).toEqual(['確認完工'])
    expect(screen.queryByText(/還沒講好工錢|記工資/)).toBeNull()
    expect(screen.queryByRole('button', { name: '傳給師傅' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '確認完工' }))
    const pay = await screen.findByRole('form', { name: '阿華的議定工錢' })
    await waitFor(() => expect(within(pay).getByRole('textbox')).toHaveValue('65000'))
    expect(primaries()).toEqual(['存工錢'])
    fireEvent.click(within(pay).getByRole('button', { name: '存工錢' }))
    expect(await screen.findByText('已確認完工，告訴師傅')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '傳給師傅' })).toBeNull()
    expect(decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')).toContain('工錢 NT$ 65,000，在連結裡就能請款')
    expect(screen.queryByText('還沒講好工錢')).toBeNull()
  })

  it('prefills the agreed pay from the same crew and trade last time, keeping manual edits', async () => {
    const posted: unknown[] = []
    const asked: string[] = []
    const history: Record<string, { amount: number; trade: string; caseId: number; caseName: string; startsOn: string }> = {
      阿明: { amount: 65000, trade: '水電', caseId: 3, caseName: '王宅', startsOn: '2026-11-03' },
      阿華: { amount: 30000, trade: '泥作', caseId: 7, caseName: '陳宅', startsOn: '2026-12-01' },
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), 'http://localhost')
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({}, 201))
        }
        if (url.pathname.endsWith('/cases/7/crew-last-pay')) {
          asked.push(`${url.searchParams.get('crewName')}|${url.searchParams.get('trade')}`)
          return Promise.resolve(jsonResponse({ last: history[url.searchParams.get('crewName') ?? ''] ?? null }))
        }
        return Promise.resolve(jsonResponse([]))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    await screen.findByText(/還沒有排程/)
    fireEvent.click(screen.getByRole('button', { name: '排工班' }))
    typeTrade('水電')
    const pay = screen.getByLabelText(/^議定工錢/) as HTMLInputElement
    typeCrew('阿明')
    await vi.waitFor(() => expect(pay.value).toBe('65000'))
    expect(screen.getByText('上次 NT$ 65,000（王宅 11/3），已帶入，可以改')).toBeInTheDocument()
    expect(asked).toContain('阿明|水電')

    typeCrew('阿華')
    expect(await screen.findByText('上次做泥作 NT$ 30,000（陳宅 12/1），工種不同沒帶入')).toBeInTheDocument()
    expect(pay.value).toBe('')

    fireEvent.change(pay, { target: { value: '40000' } })
    typeCrew('阿明')
    expect(await screen.findByText(/上次 NT\$ 65,000/)).toBeInTheDocument()
    expect(pay.value).toBe('40000')

    fireEvent.click(screen.getByRole('button', { name: '加入排程' }))
    await vi.waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toMatchObject({ trade: '水電', crewName: '阿明', agreedPay: 40000 })
  })

  it('fills agreed pay inline on a row without it and leaves sending it to the one 傳給師傅 button', async () => {
    const base = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2026-12-16', endsOn: '2026-12-16', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, claimedPay: 0 }
    let agreedPay: number | null = null
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'PUT' && url.endsWith('/schedule/4/agreed-pay')) {
          agreedPay = JSON.parse(String(init.body)).agreedPay
          return Promise.resolve(jsonResponse({ ...base, agreedPay, shareToken: '' }))
        }
        if (url.includes('/crew-last-pay')) {
          return Promise.resolve(jsonResponse({ last: null }))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/7/schedule') ? [{ ...base, agreedPay }, { ...base, id: 5, trade: '木作', agreedPay: 50000 }] : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    const mark = await screen.findByRole('button', { name: '阿明：還沒講好工錢 填上' })
    expect(screen.getAllByText('還沒講好工錢')).toHaveLength(1)
    fireEvent.click(mark)
    fireEvent.change(within(screen.getByRole('form', { name: '阿明的議定工錢' })).getByRole('textbox'), { target: { value: '12,000' } })
    fireEvent.click(screen.getByRole('button', { name: '存工錢' }))
    expect(await screen.findByText('議定工錢 NT$ 12,000・師傅已請 NT$ 0・還可請 NT$ 12,000')).toBeInTheDocument()
    expect(screen.queryByText('還沒講好工錢')).toBeNull()
  })

  function showExtraVisit(agreedPay: number | null, state: 'pending' | 'approved') {
    const visit = { id: 5, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2026-11-20', endsOn: '2026-11-22', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, agreedPay, claimedPay: 0, extraAsks: [{ issueId: 4, description: '排水管爛掉，追加 6000', amount: 6000, state, included: false }] }
    const puts: { url: string; body: Record<string, unknown> }[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'PUT') {
        puts.push({ url, body: JSON.parse(String(init.body)) })
        return Promise.resolve(jsonResponse(visit))
      }
      return Promise.resolve(jsonResponse(url.includes('/crew-last-pay') ? { last: null } : url.endsWith('/7/schedule') ? [visit] : []))
    }))
    render(
      <MemoryRouter initialEntries={[{ pathname: '/cases/7', search: '?tab=schedule', hash: '#schedule-5', state: agreedPay ? { edit: 'pay' } : null }]}>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    return puts
  }

  it('asks whether the first agreed pay already has the extra in it before saving', async () => {
    const puts = showExtraVisit(null, 'pending')
    fireEvent.click(await screen.findByRole('button', { name: '阿明：還沒講好工錢 填上' }))
    const form = within(screen.getByRole('form', { name: '阿明的議定工錢' }))
    fireEvent.change(form.getByRole('textbox'), { target: { value: '71000' } })
    fireEvent.click(form.getByRole('button', { name: '存工錢' }))
    expect(form.getByText('先選追加的錢有沒有含在工錢裡')).toBeInTheDocument()
    expect(puts).toHaveLength(0)
    expect(form.getByRole('button', { name: '還沒含，等業主同意再加' })).toBeInTheDocument()
    fireEvent.click(form.getByRole('button', { name: '上面的工錢已含' }))
    fireEvent.click(form.getByRole('button', { name: '存工錢' }))
    await vi.waitFor(() => expect(puts).toEqual([{ url: '/api/schedule/5/agreed-pay', body: { agreedPay: 71000, extras: [{ issueId: 4, included: true }] } }]))
  })

  it('opens the agreed pay from the line about the extra it lacks and adds it without typing', async () => {
    const puts = showExtraVisit(65000, 'approved')
    fireEvent.click(await screen.findByRole('button', { name: '取消' }))
    fireEvent.click(await screen.findByRole('button', { name: /^還沒含業主同意的追加 NT\$\s6,000\s?改工錢/ }))
    expect(await screen.findByLabelText(/^議定工錢/)).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: '還沒含，現在加上' }))
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(puts[0]?.body).toMatchObject({ agreedPay: 71000, extras: [{ issueId: 4, included: true }] }))
  })

  it('adds the approved extra once when the changed pay leaves it out', async () => {
    const puts = showExtraVisit(65000, 'approved')
    const pay = await screen.findByLabelText(/^議定工錢/)
    expect(screen.queryByRole('group', { name: /^追加/ })).toBeNull()
    fireEvent.change(pay, { target: { value: '66000' } })
    fireEvent.click(screen.getByRole('button', { name: '還沒含，現在加上' }))
    expect(screen.getByText(/^工錢共 NT\$ 72,000$/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(puts[0]?.body).toMatchObject({ agreedPay: 72000, extras: [{ issueId: 4, included: true }] }))
    expect(await screen.findByText(/^還沒含業主同意的追加 NT\$ 6,000$/)).toHaveClass('text-warning')
  })

  it('shows what goes along with the first message and lets the designer leave a line out', async () => {
    const day = addDays(todayInTaipei(), 5)
    const visit = { id: 9, trade: '泥作', crewName: '阿土', startsOn: day, endsOn: day, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', crewPhone: '', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, claimedPay: 0, agreedPay: null, standards: ['磁磚留縫 2 mm', '先排磚給我看'], photoItems: [{ id: 1, name: '試水水位', photoIds: [], waived: false }] }
    const server = heldServer({
      'GET /cases/7/schedule': () => ({ body: [visit] }),
      'POST /schedule/9/link': { body: { token: 'tok9', work: { items: [] } } },
      'PUT /schedule/9': () => {
        Object.assign(visit, { standards: (server.sent('PUT', '/schedule/9').at(-1)?.body as { standards: string[] } | undefined)?.standards ?? [] })
        return { body: { ...visit, shareToken: 'tok9' } }
      },
      'GET /': { body: [] },
    })
    const page = render(<ScheduleTab caseData={caseData} />, { wrapper: MemoryRouter })
    const rest = (await screen.findByText('還要準備 3 件')).closest('details') as HTMLDetailsElement
    expect(rest).not.toHaveAttribute('open')
    expect(rest).toHaveTextContent('還沒講好工錢・還沒記意外險・要拍 1 項照片')
    fireEvent.click(screen.getByRole('button', { name: '傳給師傅' }))
    const along = (await screen.findByText('一起給師傅：施工要求 2 條、要拍 1 項')).closest('details') as HTMLDetailsElement
    expect(along).toHaveAttribute('open')
    expect(screen.getByRole('link', { name: '傳到 LINE' }).compareDocumentPosition(along) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(within(along).getByRole('checkbox', { name: '先排磚給我看' }))
    expect(await screen.findByText('一起給師傅：施工要求 1 條、要拍 1 項')).toBeInTheDocument()
    await waitFor(() => expect(server.sent('PUT', '/schedule/9')[0].body).toMatchObject({ standards: ['磁磚留縫 2 mm'], photoList: ['試水水位'] }))
    await waitFor(() => expect(decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')).toContain('施工要求 1 條'))

    page.unmount()
    render(<ScheduleTab caseData={caseData} />, { wrapper: MemoryRouter })
    fireEvent.click(await screen.findByRole('button', { name: '傳給師傅' }))
    expect((await screen.findByText(/^一起給師傅/)).closest('details')).not.toHaveAttribute('open')
  })

  it('confirms an added crew in one line and points to its row without a second LINE button', async () => {
    const base = { caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', crewPhone: '', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, claimedPay: 0 }
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST' && url.endsWith('/cases/7/schedule')) {
          const body = JSON.parse(String(init.body))
          calls.push('create')
          return Promise.resolve(jsonResponse({ ...base, ...body, id: 9, endsOn: body.endsOn || body.startsOn }, 201))
        }
        if (init?.method === 'POST' && url.endsWith('/schedule/9/link')) {
          calls.push('link')
          return Promise.resolve(jsonResponse({ token: 'tok9', work: { items: [] } }))
        }
        if (url.includes('/crew-last-pay')) {
          return Promise.resolve(jsonResponse({ last: null }))
        }
        return Promise.resolve(jsonResponse([]))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    await screen.findByText(/還沒有排程/)
    fireEvent.click(screen.getByRole('button', { name: '排工班' }))
    typeTrade('水電')
    typeCrew('阿明')
    fireEvent.change(screen.getByLabelText('進場日'), { target: { value: '2026-12-16' } })
    fireEvent.change(screen.getByLabelText(/^議定工錢/), { target: { value: '12000' } })
    fireEvent.click(screen.getByRole('button', { name: '加入排程' }))

    expect(await screen.findByText('已加入 水電・阿明')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '看這筆 ›' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /LINE/ })).toBeNull()
    expect(calls).toEqual(['create'])
  })

  it('shows the changed agreed pay after the edit form without opening a second panel', async () => {
    const base = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2026-12-16', endsOn: '2026-12-18', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, claimedPay: 0 }
    let agreedPay: number | null = 50000
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'PUT' && url.endsWith('/schedule/4')) {
          agreedPay = JSON.parse(String(init.body)).agreedPay
          return Promise.resolve(jsonResponse({ ...base, agreedPay, shareToken: 'tok4' }))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/7/schedule') ? [{ ...base, agreedPay }] : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: /^更多/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: '改期、編輯' }))
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: '儲存' })).toBeNull())

    fireEvent.click(await screen.findByRole('button', { name: /^更多/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: '改期、編輯' }))
    const forms = screen.getAllByLabelText(/^議定工錢/)
    fireEvent.change(forms[forms.length - 1], { target: { value: '55000' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('議定工錢 NT$ 55,000・師傅已請 NT$ 0・還可請 NT$ 55,000')).toBeInTheDocument()
    expect(screen.getByText('師傅還沒在連結同意工錢')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /LINE/ })).toBeNull()
  })

  it('lets a finished crew confirm unsettled pay through 傳給師傅 and shows the crew acknowledgment', async () => {
    const base = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2020-12-16', endsOn: '2020-12-18', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, claimedPay: 0 }
    const schedule = [
      { ...base, agreedPay: 65000, payAck: { at: '2026-12-15T02:00:00Z', by: '阿明', amount: 65000 } },
      { ...base, id: 5, trade: '木作', crewName: '阿華', startsOn: '2020-12-19', endsOn: '2020-12-19', agreedPay: 90000, payAck: { at: '2026-12-14T02:00:00Z', by: '阿華', amount: 80000 } },
      { ...base, id: 6, trade: '油漆', crewName: '阿志', agreedPay: null, payAck: null },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST' && url.endsWith('/schedule/5/link')) {
          return Promise.resolve(jsonResponse({ token: 'tok5', work: { items: [] } }))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/7/schedule') ? schedule : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('師傅已同意 12/15')).toHaveClass('crew-status--confirmed')
    expect(screen.getByText('工錢改過，師傅 12/14 同意的是 NT$ 80,000，待再確認')).toHaveClass('crew-status--overdue')
    fireEvent.click(screen.getByRole('button', { name: '傳給師傅' }))
    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(new URL(line.getAttribute('href') ?? '').searchParams.get('text')).toBe(`阿華師傅您好，陳宅 木作 12/19 工錢講好 NT$ 90,000，有問題再跟我說\n${window.location.origin}/s/tok5`)
    expect(screen.queryByRole('button', { name: '傳給師傅' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '關閉' }))
    expect(screen.getByRole('button', { name: '傳給師傅' })).toBeInTheDocument()
  })

  it('adds pay the crew has not agreed to unless the designer unticks it', async () => {
    const start = addDays(todayInTaipei(), 1)
    const base = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: start, endsOn: start, note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, claimedPay: 0 }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST' && url.endsWith('/link')) {
          return Promise.resolve(jsonResponse({ token: 'tok', work: { items: [] } }))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/7/schedule') ? [{ ...base, agreedPay: 65000 }, { ...base, id: 5, trade: '木作', crewName: '阿華', agreedPay: null }] : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    const [paid, unpaid] = await screen.findAllByRole('button', { name: '傳給師傅' })
    const messageText = () => new URL(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '').searchParams.get('text') ?? ''
    fireEvent.click(paid)
    const option = await screen.findByRole('checkbox', { name: '訊息附上議定工錢' })
    expect(option).toBeChecked()
    expect(messageText()).toContain('工錢：NT$ 65,000，沒問題請在連結按「工錢我同意」')
    fireEvent.click(option)
    expect(messageText()).not.toContain('工錢')

    fireEvent.click(unpaid)
    await vi.waitFor(() => expect(screen.getAllByRole('link', { name: '傳到 LINE' })).toHaveLength(2))
    expect(screen.getAllByRole('checkbox', { name: '訊息附上議定工錢' })).toHaveLength(1)
  })

  it('shows the day-rate acknowledgment and asks again in the crew message after the rate changed', async () => {
    const start = addDays(todayInTaipei(), 1)
    const base = { id: 4, caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', trade: '泥作', crewName: '阿土', crewPhone: '', startsOn: start, endsOn: start, note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, claimedPay: 0, laborDays: [] }
    const schedule = [
      { ...base, agreedPay: null, dayRate: 2800, payAck: { at: '2026-12-15T02:00:00Z', by: '阿土', amount: 2500, perDay: true } },
      { ...base, id: 5, trade: '拆除', crewName: '阿勇', agreedPay: null, dayRate: 2000, payAck: { at: '2026-12-15T02:00:00Z', by: '阿勇', amount: 2000, perDay: true } },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST' && url.endsWith('/link')) {
          return Promise.resolve(jsonResponse({ token: 'tok', work: { items: [] } }))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/7/schedule') ? schedule : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('工錢改過，師傅 12/15 同意的是 點工每工 NT$ 2,500，待再確認')).toHaveClass('crew-status--overdue')
    expect(screen.getByText('師傅已同意 12/15')).toHaveClass('crew-status--confirmed')
    expect(screen.queryByText(/還沒講好工錢/)).toBeNull()

    fireEvent.click(screen.getAllByRole('button', { name: '傳給師傅' })[0])
    expect(await screen.findByRole('checkbox', { name: '訊息附上議定工錢' })).toBeChecked()
    const messageText = new URL(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '').searchParams.get('text') ?? ''
    expect(messageText).toContain('工錢：點工每工 NT$ 2,800，沒問題請在連結按「工錢我同意」')
  })

  it('prefills a last day rate only when the form is in day-rate mode', async () => {
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), 'http://localhost')
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({}, 201))
        }
        if (url.pathname.endsWith('/cases/7/crew-last-pay')) {
          return Promise.resolve(jsonResponse({ last: { amount: 2500, trade: '泥作', caseId: 3, caseName: '王宅', startsOn: '2026-11-03', perDay: true } }))
        }
        return Promise.resolve(jsonResponse([]))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    await screen.findByText(/還沒有排程/)
    fireEvent.click(screen.getByRole('button', { name: '排工班' }))
    typeTrade('泥作')
    typeCrew('阿土')
    expect(await screen.findByText('上次點工每工 NT$ 2,500（王宅 11/3），算法不同沒帶入')).toBeInTheDocument()
    expect(screen.getByLabelText(/^議定工錢/)).toHaveValue('')

    fireEvent.click(screen.getByRole('button', { name: '點工（每工單價）' }))
    expect(screen.getByLabelText(/^每工單價/)).toHaveValue('2500')
    expect(screen.getByText('上次 點工每工 NT$ 2,500（王宅 11/3），已帶入，可以改')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '加入排程' }))
    await vi.waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toMatchObject({ trade: '泥作', crewName: '阿土', agreedPay: null, dayRate: 2500 })
  })

  it('marks past schedules without a done report for the designer', async () => {
    const yesterday = addDays(todayInTaipei(), -1)
    const base = { caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', crewName: '', crewPhone: '', startsOn: addDays(yesterday, -2), endsOn: yesterday, note: '', confirmedAt: null, confirmedBy: '', doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, nextTrade: null, agreedPay: null, claimedPay: 0 }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        return Promise.resolve(jsonResponse(url.endsWith('/7/schedule') ? [
          { ...base, id: 1, trade: '水電', doneAt: null },
          { ...base, id: 2, trade: '木作', doneAt: '2026-12-01T09:00:00Z', doneBy: '阿華' },
          { ...base, id: 3, trade: '油漆', doneAt: null, startsOn: todayInTaipei(), endsOn: todayInTaipei() },
        ] : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    expect(await screen.findAllByText('過了預定完工日還沒回報')).toHaveLength(1)
    const row = screen.getByText('過了預定完工日還沒回報').closest('li') as HTMLElement
    expect(within(row).getByText('水電')).toBeInTheDocument()
  })

  it('saves the Sunday work setting with the schedule', async () => {
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({}, 201))
        }
        return Promise.resolve(jsonResponse([]))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '排工班' }))
    await screen.findByRole('group', { name: '哪個工種' })
    typeTrade('泥作')
    const sunday = screen.getByRole('checkbox', { name: '週日也上工' })
    expect(sunday).not.toBeChecked()
    fireEvent.click(sunday)
    fireEvent.click(screen.getByRole('button', { name: '加入排程' }))
    await vi.waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toMatchObject({ trade: '泥作', sundayWork: true })
  })

  it('shifts the later trades from the edit form with the rest of the edit, and only offers it for a later end', async () => {
    const base = { caseId: 7, caseName: '陳宅', caseAddress: '', siteRules: '', crewName: '阿明', crewPhone: '', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], photoItems: [], standards: [], reschedule: null, nextTrade: null, agreedPay: 5000, dayRate: null, sundayWork: false, claimedPay: 0 }
    const tiler = { ...base, id: 1, trade: '泥作', startsOn: '2099-12-14', endsOn: '2099-12-16' }
    const carpenter = { ...base, id: 2, trade: '木作', crewName: '阿華', startsOn: '2099-12-18', endsOn: '2099-12-19' }
    const planned = { id: 1, trade: '泥作', crewName: '阿明', from: { startsOn: '2099-12-14', endsOn: '2099-12-16' }, to: { startsOn: '2099-12-14', endsOn: '2099-12-18' }, confirmed: false, alongside: false, asked: false, picked: true, clashes: [], overlaps: [] }
    const plan = { version: 'v1', caseId: 7, caseName: '陳宅', workdays: 2, moved: planned, later: [], appointments: [], deliveries: [], finishOn: '', lastEndsOn: '2099-12-18' }
    const notice = { caseId: 7, caseName: '陳宅', key: 'k', visits: [{ ...tiler, endsOn: '2099-12-18', shareToken: 'abc', movedFrom: planned.from }], finishChange: null, appointments: [], deliveries: [], sent: [], reason: '' }
    const previews: string[] = []
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.includes('/schedule/1/shift')) {
          if (init?.method === 'POST') {
            posted.push(JSON.parse(String(init.body)))
            return Promise.resolve(jsonResponse(notice))
          }
          previews.push(url.split('?')[1])
          return Promise.resolve(jsonResponse(plan))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/7/schedule') ? [tiler, carpenter] : url.endsWith('/7/shift-notices') && posted.length > 0 ? [notice] : []))
      }),
    )
    render(
      <MemoryRouter>
        <ScheduleTab caseData={caseData} />
      </MemoryRouter>,
    )
    await findRowMenu('泥作')
    fireEvent.click(within(openRowMenu({ about: '泥作' })).getByRole('menuitem', { name: '改期、編輯' }))
    expect(screen.queryByRole('button', { name: '後面的一起順延' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '儲存' })).toHaveClass('button--primary')
    fireEvent.change(screen.getByLabelText('進場日'), { target: { value: '2099-12-16' } })
    expect(screen.getByLabelText('完成日（選填）')).toHaveValue('2099-12-18')
    expect(screen.getByText('和後面的木作 12/18（五）撞在一起')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '後面的一起順延' })).toHaveClass('button--primary')
    expect(screen.getByRole('button', { name: '只改這一組' })).toHaveClass('button--secondary')
    fireEvent.change(screen.getByLabelText('進場日'), { target: { value: '2099-12-14' } })
    fireEvent.change(screen.getByLabelText('完成日（選填）'), { target: { value: '2099-12-18' } })
    fireEvent.change(screen.getByLabelText('備註（會一起傳給師傅）'), { target: { value: '停後巷' } })
    fireEvent.click(await screen.findByRole('button', { name: '後面的一起順延' }))
    fireEvent.click(await screen.findByRole('button', { name: '改 1 組的日期' }))
    expect(await screen.findByRole('dialog', { name: '通知新日期' })).toBeInTheDocument()
    expect(previews).toEqual([new URLSearchParams({ startsOn: '2099-12-14', endsOn: '2099-12-18', crewName: '阿明', sundayWork: 'false' }).toString()])
    expect(posted).toEqual([expect.objectContaining({ endsOn: '2099-12-18', visit: expect.objectContaining({ trade: '泥作', note: '停後巷', agreedPay: 5000, endsOn: '2099-12-18' }) })])
    fireEvent.click(screen.getByRole('button', { name: '關閉' }))
    expect(screen.queryByLabelText('備註（會一起傳給師傅）')).not.toBeInTheDocument()
    await openReminders()
    expect(await screen.findByText('陳宅順延，還有 1 位沒通知')).toBeInTheDocument()
  })

  it('still says to send the date again after the last crew that was called off is brought back', async () => {
    const visit = { id: 9, trade: '油漆', crewName: '阿德', caseName: '陳宅', crewPhone: '', startsOn: '2099-01-05', endsOn: '2099-01-05', calledOffAt: '2026-12-15T02:00:00Z', toldOffAt: '2026-12-15T03:00:00Z', seenOffAt: null, workerDays: 0 }
    let calledOff = [visit]
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).includes('/leftover-visits')) {
        return Promise.resolve(jsonResponse([]))
      }
      calledOff = init?.method === 'POST' ? [] : calledOff
      return Promise.resolve(jsonResponse({ coming: [], calledOff }))
    }))
    render(<ScheduleTab caseData={caseData} />, { wrapper: MemoryRouter })
    fireEvent.click(await screen.findByRole('button', { name: /^復原/ }))
    expect(await screen.findByText(/記得再把日期傳給他/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^復原/ })).not.toBeInTheDocument()
  })
})
