import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CrewAssignment } from '../api/types.ts'
import SchedulePage from './SchedulePage.tsx'

function assignment(id: number, trade: string, startsOn: string, endsOn: string, caseName = '王宅'): CrewAssignment {
  return { id, caseId: id, caseName, caseAddress: '', siteRules: '', trade, crewName: '', crewPhone: '', startsOn, endsOn, note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, agreedPay: null, sundayWork: false, claimedPay: 0 }
}

describe('SchedulePage', () => {
  beforeEach(() => localStorage.setItem('scheduleView', JSON.stringify({ view: 'list' })))
  afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('lists crews per day for two weeks across cases', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T02:00:00Z'))
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        urls.push(String(input))
        const visit = { id: 5, caseId: 3, caseName: '陳宅', startsOn: '2026-12-12', startsAt: '10:00', title: '選材', place: '建材行', note: '', createdAt: '' }
        const body = String(input).includes('/material-orders') ? { orders: [] } : /(shift-notices|away-periods)$/.test(String(input)) ? [] : String(input).includes('/appointments?') ? [visit] : [assignment(1, '水電', '2026-12-10', '2026-12-11'), assignment(2, '泥作', '2026-12-15', '2026-12-15', '林宅')]
        return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter>
        <SchedulePage />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: '今天 12/10（四） 1 組' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '明天 12/11（五） 1 組' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '12/15（二） 1 組' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: '12/12（六）' })).toBeInTheDocument()
    expect(screen.getByText('業主到場：選材')).toBeInTheDocument()
    expect(screen.getByText('陳宅・12/12（六） 10:00・建材行')).toBeInTheDocument()
    expect(urls.find((url) => url.includes('/schedule?'))).toContain('from=2026-12-10&to=2027-01-06')
    fireEvent.click(screen.getByRole('button', { name: '後兩週 ›' }))
    await vi.waitFor(() => expect(urls.at(-1)).toContain('from=2026-12-24&to=2027-01-06'))
  })

  it('marks the completion day, drops later days and shows case off days as not workable', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-21T02:00:00Z'))
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const ming = { ...assignment(1, '水電', '2026-12-21', '2026-12-28'), crewName: '阿明', doneAt: '2026-12-23T02:00:00Z' }
        const offDays = [
          { date: '2026-12-25', reason: '行憲紀念日' },
          { date: '2026-12-27', reason: '週日' },
        ]
        const body = String(input).includes('/material-orders') ? { orders: [] } : /(shift-notices|away-periods)$/.test(String(input)) ? [] : String(input).includes('/appointments?') ? [] : [ming, { ...assignment(2, '木作', '2026-12-25', '2026-12-29', '林宅'), offDays }]
        return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter>
        <SchedulePage />
      </MemoryRouter>,
    )

    const doneDay = await screen.findByRole('region', { name: '12/23（三）' })
    expect(doneDay).toHaveTextContent('水電・阿明')
    expect(doneDay).toHaveTextContent('已完工')
    expect(screen.getByRole('region', { name: '明天 12/22（二）' })).not.toHaveTextContent('已完工')
    expect(screen.queryByRole('region', { name: '12/24（四）' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: '12/26（六）' })).toHaveTextContent('木作')
    const holiday = screen.getByRole('region', { name: '12/25（五）' })
    expect(holiday).toHaveTextContent('不能施工：林宅（行憲紀念日）')
    expect(holiday).not.toHaveTextContent('木作')
    const sunday = screen.getByRole('region', { name: '12/27（日）' })
    expect(sunday).toHaveTextContent('不能施工：林宅（週日）')
    expect(sunday).not.toHaveTextContent('木作')
    expect(sunday).not.toHaveTextContent('組')
    expect(screen.getByRole('region', { name: '12/28（一）' })).not.toHaveTextContent('水電')
  })

  it('warns on a phone about a clash after the two shown weeks, like the desktop board does', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-21T02:00:00Z'))
    localStorage.setItem('scheduleView', JSON.stringify({ view: 'board' }))
    const crews = [
      { ...assignment(1, '泥作', '2027-01-04', '2027-01-08'), crewName: '阿土' },
      { ...assignment(2, '泥作', '2027-01-07', '2027-01-12', '林宅'), crewName: '阿土' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => jsonResponse(String(input).includes('/material-orders') ? { orders: [] } : /shift-notices$|away-periods$|appointments\?|sites\?/.test(String(input)) ? [] : crews)),
    )
    render(
      <MemoryRouter>
        <SchedulePage />
      </MemoryRouter>,
    )
    const clash = await screen.findByRole('region', { name: '撞期' })
    expect(clash).toHaveTextContent('撞期：阿土 1/7～1/8')
    expect(screen.getByText('12/21（一）～1/3（日）')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /泥作/ })).not.toBeInTheDocument()
    fireEvent.click(within(clash).getByRole('button'))
    expect(await screen.findByText('1/4（一）～1/17（日）')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /泥作，阿土，王宅.*撞期，也排在林宅/ })).toBeInTheDocument()
  })

  it('starts at today even when no crew comes today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-21T02:00:00Z'))
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        Promise.resolve(new Response(JSON.stringify(String(input).includes('/material-orders') ? { orders: [] } : /(shift-notices|away-periods)$/.test(String(input)) ? [] : String(input).includes('/appointments?') ? [] : [assignment(1, '水電', '2026-12-23', '2026-12-23')]), { headers: { 'Content-Type': 'application/json' } })),
      ),
    )
    render(
      <MemoryRouter>
        <SchedulePage />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('link', { name: /水電/ })).toHaveAttribute('href', '/cases/1?tab=schedule#schedule-1')
    expect(screen.getAllByRole('region').map((day) => day.textContent)).toEqual(['今天 12/21（一） 沒有排工班', expect.stringContaining('12/23（三）')])
  })
})

function jsonResponse(body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
}

describe('SchedulePage board', () => {
  const calendar = { offWeekdays: [0], offDates: [{ date: '2026-12-25', reason: '行憲紀念日' }] }
  const sites = [
    { caseId: 1, caseName: '王宅', workCalendar: calendar },
    { caseId: 2, caseName: '林宅', workCalendar: calendar },
    { caseId: 3, caseName: '陳宅', workCalendar: calendar },
  ]
  const ming = { ...assignment(1, '水電', '2026-12-23', '2026-12-24'), crewName: '阿明', crewPhone: '0912-345-678', confirmedAt: '2026-12-20T02:00:00Z' }
  const saved = { ...ming, startsOn: '2026-12-24', endsOn: '2026-12-26', confirmedAt: null, shareToken: 'abc', undoKey: 'u1', dateChange: { startsOn: '2026-12-23', endsOn: '2026-12-24' } }
  const shiftPlan = { version: 'v1', caseId: 1, caseName: '王宅', workdays: 1, moved: { id: 1, trade: '水電', crewName: '阿明', from: { startsOn: '2026-12-23', endsOn: '2026-12-24' }, to: { startsOn: '2026-12-24', endsOn: '2026-12-26' }, confirmed: true, alongside: false, asked: false, picked: true, clashes: [], overlaps: [] }, later: [], appointments: [], deliveries: [], finishOn: '', lastEndsOn: '2026-12-26' }
  const order = { id: 8, caseId: 3, caseName: '陳宅', caseAddress: '', item: '浴室磁磚', vendor: '冠軍', trade: '泥作', expectedOn: '2026-12-24', orderedOn: '2026-12-10', arrivedOn: '', crewStartsOn: '2026-12-23', warnings: ['late_for_crew'] }
  let puts: unknown[]
  let undone: unknown[]
  let fresh: object
  let later: object[]
  let untold: object[]
  let untoldFails: boolean
  let away: object[]
  let orders: object[]
  let deliveriesFail: boolean

  function show() {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-21T02:00:00Z'))
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'PUT') {
          puts.push(JSON.parse(String(init.body)))
          return jsonResponse(saved)
        }
        if (url.endsWith('/cases/1/shift-notice')) {
          untold = []
          return Promise.resolve(new Response(null, { status: 204 }))
        }
        if (url.endsWith('/shift-notices')) {
          return untoldFails ? Promise.resolve(new Response('{}', { status: 500 })) : jsonResponse(untold)
        }
        if (url.endsWith('/away-periods')) {
          return jsonResponse(away)
        }
        if (url.includes('/cases/1/shift-undo')) {
          undone.push(JSON.parse(String(init?.body)))
          puts = []
          return Promise.resolve(new Response(null, { status: 204 }))
        }
        if (url.includes('/schedule/sites')) {
          return jsonResponse(sites)
        }
        if (url.includes('/cases/1/schedule')) {
          return jsonResponse([fresh, ...later])
        }
        if (url.includes('/schedule/1/shift')) {
          return jsonResponse(shiftPlan)
        }
        if (url.endsWith('/material-orders')) {
          return deliveriesFail ? Promise.resolve(new Response('{}', { status: 500 })) : jsonResponse({ orders })
        }
        const visit = { id: 5, caseId: 2, caseName: '林宅', startsOn: '2026-12-22', startsAt: '10:00', title: '選材', place: '', note: '', createdAt: '' }
        return jsonResponse(url.includes('/appointments?') ? [visit] : [puts.length > 0 ? saved : ming, { ...assignment(2, '木作', '2026-12-24', '2026-12-24', '林宅'), crewName: '阿明' }])
      }),
    )
    return render(
      <MemoryRouter>
        <SchedulePage />
      </MemoryRouter>,
    )
  }

  beforeEach(() => {
    puts = []
    undone = []
    fresh = ming
    later = []
    untold = []
    untoldFails = false
    away = []
    orders = []
    deliveriesFail = false
  })

  afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('shows one row per site, names the double booking and leads from an empty day to booking a crew', async () => {
    const { container } = show()
    const board = await screen.findByRole('list', { name: '各工地這兩週的行程' })
    expect([...board.querySelectorAll('.board__name')].map((name) => name.textContent)).toEqual(['王宅', '林宅', '陳宅'])
    expect(await screen.findByRole('button', { name: '業主 10:00，選材，林宅，12/22（二） 10:00' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '水電，阿明，王宅，12/23（三）～12/24（四），師傅已確認，撞期，也排在林宅' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '撞期' })).toHaveTextContent('撞期：阿明 12/24王宅、林宅')
    expect(screen.getByRole('link', { name: '陳宅 12/22（二）排工班' })).toHaveAttribute('href', '/cases/3?tab=schedule&add=crew&on=2026-12-22')
    expect(screen.queryByRole('link', { name: '王宅 12/23（三）排工班' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '陳宅 12/25（五）排工班' })).not.toBeInTheDocument()
    expect(container.querySelector('[data-day="2026-12-25"]')).toHaveTextContent('五 休')
  })

  it('remembers the chosen view', async () => {
    const first = show()
    await screen.findByRole('list', { name: '各工地這兩週的行程' })
    fireEvent.click(screen.getByRole('button', { name: '逐日清單' }))
    expect(screen.getByRole('region', { name: '12/24（四）' })).toHaveTextContent('撞期：同一天也排在林宅')
    first.unmount()
    show()
    expect(await screen.findByRole('region', { name: '12/24（四）' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '逐日清單' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('opens a visit, moves it past the days off and offers the message for the crew', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: /^水電，阿明/ }))
    const sheet = within(screen.getByRole('dialog', { name: '水電・阿明' }))
    expect(sheet.getByRole('link', { name: '撥打給阿明' })).toHaveAttribute('href', 'tel:0912345678')
    expect(sheet.getByRole('link', { name: '找別人來做' })).toHaveAttribute('href', '/schedule/1/stand-in')
    expect(sheet.getByRole('link', { name: '看這筆排程 ›' })).toHaveAttribute('href', '/cases/1?tab=schedule#schedule-1')
    fireEvent.click(sheet.getByRole('button', { name: '延後一天' }))
    expect(sheet.getByText('12/24（四）～12/26（六）')).toBeInTheDocument()
    expect(sheet.getByText('師傅要重新確認進場。')).toBeInTheDocument()
    fireEvent.click(await sheet.findByRole('button', { name: '儲存新日期' }))
    expect(await sheet.findByText('✓ 已改到 12/24（四）～12/26（六）')).toBeInTheDocument()
    expect(puts).toEqual([expect.objectContaining({ trade: '水電', crewName: '阿明', startsOn: '2026-12-24', endsOn: '2026-12-26' })])
    expect(decodeURIComponent(sheet.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')).toContain('原本 12/23（三）～12/24（四），改成 12/24（四）～12/26（六）')
    fireEvent.click(sheet.getByRole('button', { name: '關閉' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('says before saving which other trade is on the site those days', async () => {
    later = [{ ...assignment(6, '木作', '2026-12-26', '2026-12-29'), caseId: 1 }]
    show()
    fireEvent.click(await screen.findByRole('button', { name: /^水電，阿明/ }))
    fireEvent.click(screen.getByRole('button', { name: '延後一天' }))
    expect(await screen.findByText('同一個工地還有：木作 12/26')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '儲存新日期' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: '提早一天' }))
    expect(screen.queryByText(/^同一個工地還有/)).not.toBeInTheDocument()
  })

  it('takes back a changed date in one step until it is sent', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: /^水電，阿明/ }))
    const sheet = within(screen.getByRole('dialog', { name: '水電・阿明' }))
    fireEvent.click(sheet.getByRole('button', { name: '延後一天' }))
    fireEvent.click(await sheet.findByRole('button', { name: '儲存新日期' }))
    fireEvent.click(await sheet.findByRole('button', { name: '復原' }))
    expect(await sheet.findByText('✓ 已改回 12/23（三）～12/24（四）')).toBeInTheDocument()
    expect(undone).toEqual([{ key: 'u1' }])
    expect(sheet.getByText('師傅已確認進場')).toBeInTheDocument()
    fireEvent.click(sheet.getByRole('button', { name: '延後一天' }))
    fireEvent.click(await sheet.findByRole('button', { name: '儲存新日期' }))
    await sheet.findByRole('button', { name: '復原' })
    fireEvent.click(sheet.getByRole('link', { name: '傳到 LINE' }))
    expect(sheet.queryByRole('button', { name: '復原' })).not.toBeInTheDocument()
  })

  it('does not overwrite a visit that changed in the meantime', async () => {
    show()
    fresh = { ...ming, startsOn: '2026-12-28', endsOn: '2026-12-29' }
    fireEvent.click(await screen.findByRole('button', { name: /^水電，阿明/ }))
    fireEvent.click(screen.getByRole('button', { name: '延後一天' }))
    fireEvent.click(await screen.findByRole('button', { name: '儲存新日期' }))
    expect(await screen.findByText(/這筆排程剛剛改過，還沒存/)).toBeInTheDocument()
    expect(puts).toEqual([])
  })

  it('shows what arrives on its day, on the board and in the list', async () => {
    orders = [order, { ...order, id: 9, item: '馬桶', vendor: '', trade: '', warnings: [] }]
    show()
    fireEvent.click(await screen.findByRole('button', { name: '到貨，浴室磁磚、馬桶，陳宅，12/24（四）' }))
    const sheet = within(screen.getByRole('dialog', { name: '材料到貨' }))
    expect(sheet.getByText('陳宅・冠軍・泥作用')).toBeInTheDocument()
    expect(sheet.getByText('泥作 12/23（三）進場，晚 1 天到')).toBeInTheDocument()
    expect(sheet.getAllByRole('link')[0]).toHaveAttribute('href', '/cases/3?tab=selections#material-orders')
    fireEvent.click(sheet.getByRole('button', { name: '關閉' }))
    fireEvent.click(screen.getByRole('button', { name: '逐日清單' }))
    expect(screen.getByRole('region', { name: '12/24（四）' })).toHaveTextContent('到貨：浴室磁磚')
  })

  it('says when the deliveries could not be read', async () => {
    deliveriesFail = true
    show()
    expect(await screen.findByText('材料到貨沒載入完，到貨的日子可能沒列出來。')).toBeInTheDocument()
  })

  it('offers to shift the rest only for a later date with someone still to come', async () => {
    later = [{ ...assignment(6, '木作', '2026-12-28', '2026-12-29'), caseId: 1 }]
    show()
    fireEvent.click(await screen.findByRole('button', { name: /^水電，阿明/ }))
    expect(screen.queryByRole('button', { name: '後面的一起順延' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '提早一天' }))
    await screen.findByRole('button', { name: '儲存新日期' })
    expect(screen.queryByRole('button', { name: '後面的一起順延' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '延後一天' }))
    fireEvent.click(screen.getByRole('button', { name: '延後一天' }))
    fireEvent.click(await screen.findByRole('button', { name: '後面的一起順延' }))
    expect(await screen.findByRole('dialog', { name: '後面的一起順延' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: '改 1 組的日期' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: '水電・阿明' })).not.toBeInTheDocument()
    expect(puts).toEqual([])
  })

  it('leads back to the crews not told yet', async () => {
    untold = [{ caseId: 1, caseName: '王宅', key: 'k', visits: [{ ...saved, movedFrom: saved.dateChange }], finishChange: null, appointments: [], deliveries: [], sent: [], reason: '' }]
    fresh = saved
    show()
    expect(await screen.findByText('王宅順延，還有 1 位沒通知')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '繼續通知：王宅' }))
    const sheet = within(await screen.findByRole('dialog', { name: '通知新日期' }))
    fireEvent.click(sheet.getByRole('button', { name: '其他的不用傳' }))
    await waitFor(() => expect(screen.queryByText('王宅順延，還有 1 位沒通知')).not.toBeInTheDocument())
  })

  it('says when the crews not told yet could not be read', async () => {
    untoldFails = true
    show()
    expect(await screen.findByText('順延後還沒通知的名單沒載入完，可能沒列出來。')).toBeInTheDocument()
  })

  describe('at the desk', () => {
    beforeEach(() => vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('1024px') })))

    async function deskBar() {
      show()
      await screen.findByRole('list', { name: '各工地這四週的行程' })
      await vi.waitFor(() => expect(document.querySelector('.desk-board')).not.toBeNull())
      const bar = screen.getByRole('button', { name: /^水電，阿明/ })
      bar.focus()
      return bar
    }

    it('shows four weeks with the state in words', async () => {
      const bar = await deskBar()
      expect(bar).toHaveTextContent('水電阿明師傅已確認')
      expect(document.querySelectorAll('[data-day]')).toHaveLength(28)
      expect([...document.querySelectorAll('.board__month')].map((month) => month.textContent)).toEqual(['12 月', '1 月'])
      fireEvent.click(screen.getByRole('button', { name: '後兩週 ›' }))
      fireEvent.click(await screen.findByRole('button', { name: '回到今天' }))
      expect(screen.queryByRole('button', { name: '回到今天' })).not.toBeInTheDocument()
    })

    it('moves a crew with the arrow keys, saying the new dates, and only saves from the panel', async () => {
      const bar = await deskBar()
      expect(bar).toHaveAccessibleDescription(/改日期.*Shift/)
      fireEvent.keyDown(bar, { key: 'ArrowRight' })
      expect(screen.getByText('改到 12/24（四）～12/26（六）・2 天，撞期：也排在林宅')).toBeInTheDocument()
      fireEvent.keyDown(bar, { key: 'Escape' })
      expect(screen.queryByText(/^改到/)).not.toBeInTheDocument()
      fireEvent.keyDown(bar, { key: 'ArrowRight' })
      fireEvent.keyDown(bar, { key: 'ArrowRight', shiftKey: true })
      fireEvent.click(bar)
      const panel = within(screen.getByRole('dialog', { name: '水電・阿明' }))
      expect(panel.getByText('12/24（四）～12/28（一）')).toBeInTheDocument()
      expect(puts).toEqual([])
      fireEvent.click(panel.getByRole('button', { name: '少做一天' }))
      fireEvent.click(await panel.findByRole('button', { name: '儲存新日期' }))
      expect(await panel.findByText('✓ 已改到 12/24（四）～12/26（六）')).toBeInTheDocument()
      expect(puts).toEqual([expect.objectContaining({ startsOn: '2026-12-24', endsOn: '2026-12-26' })])
      expect(document.querySelector('.board__bar--proposed')).toBeNull()
    })

    it('keeps the board usable beside the panel, so another crew opens with one click', async () => {
      const bar = await deskBar()
      fireEvent.click(bar)
      expect(screen.getByRole('dialog', { name: '水電・阿明' })).toHaveAttribute('aria-modal', 'false')
      fireEvent.click(screen.getByRole('button', { name: /^木作，阿明/ }))
      expect(screen.getByRole('dialog', { name: '木作・阿明' })).toBeInTheDocument()
      expect(screen.queryByRole('dialog', { name: '水電・阿明' })).not.toBeInTheDocument()
    })

    it('writes on the four weeks which days the designer is away', async () => {
      away = [{ id: 1, startsOn: '2027-01-08', endsOn: '2027-01-09', note: '回老家' }]
      await deskBar()
      expect(await screen.findByRole('link', { name: '你不在：1/8（五）～1/9（六） ›' })).toHaveAttribute('href', '/studio/days-away')
      expect(screen.getAllByText('不在')).toHaveLength(2)
      expect(screen.getByText('你不在')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: '陳宅 1/8（五）排工班，你不在' })).toBeInTheDocument()
    })

    it('picks several empty days with Shift and the arrow keys', async () => {
      await deskBar()
      const day = screen.getByRole('link', { name: '陳宅 12/23（三）排工班' })
      day.focus()
      fireEvent.keyDown(day, { key: 'ArrowRight', shiftKey: true })
      fireEvent.keyDown(day, { key: 'ArrowRight', shiftKey: true })
      expect(screen.getByText('排工班 12/23（三）～12/26（六）・3 天')).toBeInTheDocument()
      fireEvent.keyDown(day, { key: 'ArrowRight' })
      expect(screen.getByRole('link', { name: '陳宅 12/24（四）排工班' })).toHaveFocus()
    })
  })

  it('says on the phone board and in the list which days the designer is away', async () => {
    away = [
      { id: 1, startsOn: '2026-12-22', endsOn: '2026-12-23', note: '' },
      { id: 2, startsOn: '2027-03-01', endsOn: '2027-03-02', note: '' },
    ]
    show()
    expect(await screen.findByRole('link', { name: '你不在：12/22（二）～12/23（三） ›' })).toBeInTheDocument()
    expect(await screen.findAllByText('不在')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: '逐日清單' }))
    expect(screen.getByRole('heading', { name: /12\/22（二）/ })).toHaveTextContent('你不在')
  })
})
