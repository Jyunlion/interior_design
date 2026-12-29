import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewReminder, DayReminders } from '../api/types.ts'
import TomorrowReminders from './TomorrowReminders.tsx'

function crew(id: number, trade: string, crewName: string, shareToken: string): CrewReminder {
  return { id, caseId: 1, caseName: '王宅', caseAddress: '', siteRules: '', trade, crewName, crewPhone: '', startsOn: '2026-12-11', endsOn: '2026-12-11', note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, agreedPay: null, sundayWork: false, claimedPay: 0, shareToken, work: [] }
}

const reminders: DayReminders = {
  crews: [crew(1, '水電', '阿明', 'crew-a'), crew(2, '泥作', '', '')],
  appointments: [
    { id: 5, caseId: 1, caseName: '王宅', createdAt: '2026-12-01T00:00:00Z', startsOn: '2026-12-11', startsAt: '10:00', title: '丈量', place: '', note: '', agreed: false, reply: null, clientName: '王大明', clientPhone: '0912-345-678', caseAddress: '', progressToken: 'progress-1' },
  ],
}

function json(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

function renderBlock() {
  return render(
    <MemoryRouter>
      <TomorrowReminders />
    </MemoryRouter>,
  )
}

describe('TomorrowReminders', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.useRealTimers()
    localStorage.clear()
  })

  it('lists tomorrow by Taipei date, makes a missing crew link on tap and records who was reminded', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        calls.push(`${init?.method ?? 'GET'} ${url}`)
        if (url.includes('/day-reminders')) {
          return json(reminders)
        }
        if (url.endsWith('/schedule/2/link')) {
          return json({ token: 'crew-b' })
        }
        return json({ id: 5, sentAt: '2026-12-10T13:00:00Z' })
      }),
    )
    renderBlock()

    expect(await screen.findByRole('heading', { name: '明天 還有 3 個沒提醒' })).toBeInTheDocument()
    expect(calls).toEqual(['GET /api/day-reminders?day=2026-12-11'])
    expect(screen.getByRole('link', { name: '撥打給業主丈量' })).toHaveAttribute('href', 'tel:0912345678')
    expect(screen.getByText('還沒傳給業主')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '撥打給阿明' })).toBeNull()

    const remindMing = screen.getByRole('link', { name: '用 LINE 提醒阿明' })
    expect(decodeURIComponent(remindMing.getAttribute('href') ?? '')).toContain('/s/crew-a')
    fireEvent.click(remindMing)
    expect(screen.getByText('✓ 今天已提醒')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '明天 還有 2 個沒提醒' })).toBeInTheDocument()
    expect(localStorage.getItem('reminded:2026-12-10')).toBe('["crew-1"]')

    const line = { opener: window, location: { replace: vi.fn() }, close: vi.fn() }
    const open = vi.spyOn(window, 'open').mockReturnValue(line as unknown as Window)
    fireEvent.click(screen.getByRole('button', { name: '用 LINE 提醒泥作師傅' }))
    expect(open).toHaveBeenCalledOnce()
    expect(await screen.findByRole('link', { name: '再傳 LINE 提醒泥作師傅' })).toBeInTheDocument()
    expect(decodeURIComponent(line.location.replace.mock.calls[0][0])).toContain('/s/crew-b')
    expect(line.opener).toBeNull()
    expect(calls).toContain('POST /api/schedule/2/link')
    expect(screen.getByRole('heading', { name: '明天 還有 1 個沒提醒' })).toBeInTheDocument()

    const remindClient = screen.getByRole('link', { name: '用 LINE 提醒業主丈量' })
    const text = decodeURIComponent(remindClient.getAttribute('href') ?? '')
    expect(text).toContain('王大明您好')
    expect(text).toContain('/s/progress-1')
    expect(text).toContain('按「可以到」或「想改時間」')
    fireEvent.click(remindClient)
    expect(await screen.findByText('已傳 12/10 21:00，還沒回覆')).toBeInTheDocument()
    expect(calls).toContain('POST /api/appointments/5/sent')
  })

  it.each([
    ['the phone blocks the new window', false, true],
    ['the link cannot be made', true, false],
  ])('does not count a crew as reminded when %s', async (_, opens, linked) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    const line = { opener: window, location: { replace: vi.fn() }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(opens ? (line as unknown as Window) : null)
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          return linked ? json({ token: 'crew-b' }) : json({ error: '連結沒產生' }, 500)
        }
        return json({ crews: [crew(2, '泥作', '', '')], appointments: [] })
      }),
    )
    renderBlock()
    fireEvent.click(await screen.findByRole('button', { name: '用 LINE 提醒泥作師傅' }))
    if (linked) {
      const again = await screen.findByRole('link', { name: '用 LINE 提醒泥作師傅' })
      expect(decodeURIComponent(again.getAttribute('href') ?? '')).toContain('/s/crew-b')
    } else {
      expect(await screen.findByRole('alert')).toBeInTheDocument()
      expect(line.close).toHaveBeenCalled()
      expect(line.location.replace).not.toHaveBeenCalled()
    }
    expect(screen.getByRole('heading', { name: '明天 還有 1 個沒提醒' })).toBeInTheDocument()
  })

  it('leaves out crews who confirmed the week plan or got it today, and asks the rest again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    const friday = '2026-12-08T10:00:00Z'
    const crews = [
      { ...crew(1, '水電', '阿明', 'crew-a'), sentAt: friday, confirmedAt: '2026-12-08T11:00:00Z' },
      { ...crew(2, '泥作', '阿土', 'crew-b'), sentAt: '2026-12-10T11:00:00Z' },
      { ...crew(3, '木作', '阿木', 'crew-c'), sentAt: friday },
    ]
    const posted: unknown[] = []
    vi.stubGlobal('fetch', vi.fn((_: RequestInfo | URL, init?: RequestInit) => {
      if (init?.body) {
        posted.push(JSON.parse(String(init.body)))
      }
      return json({ crews, appointments: [] })
    }))
    renderBlock()
    expect(await screen.findByRole('heading', { name: '明天 還有 1 個沒提醒' })).toBeInTheDocument()
    expect(screen.getByText('✓ 傳過行程，已確認')).toBeInTheDocument()
    expect(screen.getByText('✓ 今天已傳行程')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: '用 LINE 提醒阿木' }))
    expect(screen.getByRole('heading', { name: '明天 都提醒過了' })).toBeInTheDocument()
    expect(posted).toEqual([{ visits: [{ id: 3, startsOn: '2026-12-11', endsOn: '2026-12-11' }] }])
  })

  it('confirms tomorrow with a new client by LINE, without a case or a link to make', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    const newClient = { ...reminders.appointments[0], id: 0, caseId: 0, intakeId: 9, caseName: '林小姐', title: '見面', agreed: true, place: '板橋區文化路 1 號', clientName: '林小姐' }
    vi.stubGlobal('fetch', vi.fn(() => json({ crews: [], appointments: [newClient, { ...newClient, intakeId: 10, caseName: '', clientName: '', clientPhone: '', place: '', startsAt: '' }] })))
    renderBlock()
    expect(await screen.findByRole('heading', { name: '明天 還有 2 個沒提醒' })).toBeInTheDocument()
    expect(screen.getByText('10:00 林小姐、新客')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^新客見面：林小姐/ })).toHaveAttribute('href', '/intakes?open=9')
    expect(screen.getByText('12/11（五） 10:00・板橋區文化路 1 號')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '撥打給林小姐' })).toHaveAttribute('href', 'tel:0912345678')
    expect(screen.queryByRole('button', { name: /LINE/ })).toBeNull()
    const text = (who: string) => new URL(screen.getByRole('link', { name: `用 LINE 提醒${who}` }).getAttribute('href') ?? '').searchParams.get('text')
    expect(text('林小姐')).toBe('林小姐您好，跟您確認明天的見面：\n時間：12/11（五） 10:00\n地點：板橋區文化路 1 號\n時間或地點需要調整的話，直接回覆我就可以，謝謝！')
    expect(text('新客')).toBe('您好，跟您確認明天的見面：\n時間：12/11（五）\n時間需要調整的話，直接回覆我就可以，謝謝！')
    fireEvent.click(screen.getByRole('link', { name: '用 LINE 提醒林小姐' }))
    expect(screen.getByRole('heading', { name: '明天 還有 1 個沒提醒' })).toBeInTheDocument()
    expect(localStorage.getItem('reminded:2026-12-10')).toBe('["intake-9"]')
  })

  it('marks crews without agreed pay for the designer only, never in the LINE text', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    const agreed = { ...crew(3, '木作', '阿華', 'crew-c'), agreedPay: 80000 }
    vi.stubGlobal('fetch', vi.fn(() => json({ crews: [crew(1, '水電', '阿明', 'crew-a'), agreed], appointments: [] })))
    renderBlock()
    const ming = (await screen.findByRole('link', { name: '用 LINE 提醒阿明' })).closest('li')
    const hua = screen.getByRole('link', { name: '用 LINE 提醒阿華' }).closest('li')
    expect(ming).toHaveTextContent('還沒講好工錢')
    expect(hua).not.toHaveTextContent('還沒講好工錢')
    expect(screen.getAllByText('還沒講好工錢')).toHaveLength(1)
    const text = decodeURIComponent(screen.getByRole('link', { name: '用 LINE 提醒阿明' }).getAttribute('href') ?? '')
    expect(text).not.toContain('工錢')
  })

  it('keeps earlier reminders from today and shows nothing when tomorrow is empty', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    localStorage.setItem('reminded:2026-12-10', '["crew-1","crew-2","appointment-5"]')
    vi.stubGlobal('fetch', vi.fn(() => json(reminders)))
    const { unmount } = renderBlock()
    expect(await screen.findByRole('heading', { name: '明天 都提醒過了' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '再傳 LINE 提醒阿明' })).toHaveTextContent('再傳')
    unmount()

    vi.stubGlobal('fetch', vi.fn(() => json({ crews: [], appointments: [] })))
    const { container } = renderBlock()
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the client reply and drops the reply nudge once they replied', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    const replied = { status: 'reschedule' as const, by: '王太太', at: '', startsOn: '2026-12-13', startsAt: '', message: '' }
    const appointment = { ...reminders.appointments[0], progressToken: 'progress-1', reply: replied }
    vi.stubGlobal('fetch', vi.fn(() => json({ crews: [], appointments: [appointment] })))
    renderBlock()
    expect(await screen.findByText('業主想改時間')).toBeInTheDocument()
    const text = decodeURIComponent(screen.getByRole('link', { name: '用 LINE 提醒業主丈量' }).getAttribute('href') ?? '')
    expect(text).toContain('/s/progress-1')
    expect(text).not.toContain('可以到')
  })

  it('fills agreed pay inline from the mark, prefilled with the last same-trade pay, and drops the mark after saving', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    const calls: { method: string; url: string; body?: string }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        calls.push({ method: init?.method ?? 'GET', url, body: init?.body as string | undefined })
        if (url.includes('/day-reminders')) {
          return json({ crews: [crew(1, '水電', '阿明', 'crew-a')], appointments: [] })
        }
        if (url.includes('/crew-last-pay')) {
          return json({ last: { amount: 65000, trade: '水電', caseId: 4, caseName: '林宅', startsOn: '2026-11-01' } })
        }
        return json({ ...crew(1, '水電', '阿明', 'crew-a'), agreedPay: 68000 })
      }),
    )
    renderBlock()
    fireEvent.click(await screen.findByRole('button', { name: '阿明：還沒講好工錢 填上' }))
    const field = await screen.findByDisplayValue('65000')
    expect(screen.getByText(/上次 NT\$ 65,000（林宅 11\/1）/)).toBeInTheDocument()
    expect(calls.map((call) => call.url)).toContain('/api/cases/1/crew-last-pay?crewName=%E9%98%BF%E6%98%8E&trade=%E6%B0%B4%E9%9B%BB')

    fireEvent.change(field, { target: { value: '68,000' } })
    fireEvent.click(screen.getByRole('button', { name: '存工錢' }))
    const line = await screen.findByRole('link', { name: 'LINE 給師傅確認工錢：阿明' })
    expect(screen.queryByText('還沒講好工錢')).toBeNull()
    const save = calls.find((call) => call.method === 'PUT')
    expect(save?.url).toBe('/api/schedule/1/agreed-pay')
    expect(JSON.parse(save?.body ?? '{}')).toEqual({ agreedPay: 68000 })
    expect(screen.queryByRole('form', { name: '阿明的議定工錢' })).toBeNull()
    expect(new URL(line.getAttribute('href') ?? '').searchParams.get('text')).toBe(`阿明師傅您好，王宅 水電 12/11 工錢講好 NT$ 68,000，有問題再跟我說\n${window.location.origin}/s/crew-a`)
    fireEvent.click(screen.getByRole('button', { name: '關閉' }))
    expect(screen.queryByRole('link', { name: 'LINE 給師傅確認工錢：阿明' })).toBeNull()
  })

  it('defaults the inline pay to day rate when this crew was last paid by the day and saves it as dayRate', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    const calls: { method: string; url: string; body?: string }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        calls.push({ method: init?.method ?? 'GET', url, body: init?.body as string | undefined })
        if (url.includes('/day-reminders')) {
          return json({ crews: [crew(1, '泥作', '阿土', 'crew-a')], appointments: [] })
        }
        if (url.includes('/crew-last-pay')) {
          return json({ last: { amount: 2500, trade: '泥作', caseId: 4, caseName: '林宅', startsOn: '2026-11-01', perDay: true } })
        }
        return json({ ...crew(1, '泥作', '阿土', 'crew-a'), dayRate: 2800 })
      }),
    )
    renderBlock()
    fireEvent.click(await screen.findByRole('button', { name: '阿土：還沒講好工錢 填上' }))
    const field = await screen.findByDisplayValue('2500')
    expect(screen.getByRole('button', { name: '點工（每工）' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('每工單價（泥作）')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '包工' }))
    expect(field).toHaveValue('')
    expect(screen.getByText(/算法不同沒帶入/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '點工（每工）' }))
    expect(field).toHaveValue('2500')

    fireEvent.change(field, { target: { value: '2,800' } })
    fireEvent.click(screen.getByRole('button', { name: '存工錢' }))
    const line = await screen.findByRole('link', { name: 'LINE 給師傅確認工錢：阿土' })
    expect(screen.queryByText('還沒講好工錢')).toBeNull()
    const save = calls.find((call) => call.method === 'PUT')
    expect(JSON.parse(save?.body ?? '{}')).toEqual({ agreedPay: null, dayRate: 2800 })
    expect(new URL(line.getAttribute('href') ?? '').searchParams.get('text')).toContain('工錢講好 點工每工 NT$ 2,800')
    fireEvent.click(screen.getByRole('button', { name: '關閉' }))
    expect(screen.queryByRole('button', { name: '阿土：還沒講好工錢 填上' })).toBeNull()
  })

  it('rejects a day rate above the limit while a lump sum of that size is fine', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        String(input).includes('/day-reminders') ? json({ crews: [crew(2, '泥作', '', '')], appointments: [] }) : json({ last: null }),
      ),
    )
    renderBlock()
    fireEvent.click(await screen.findByRole('button', { name: '泥作師傅：還沒講好工錢 填上' }))
    expect(screen.getByRole('button', { name: '包工' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '150000' } })
    expect(screen.getByRole('button', { name: '存工錢' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: '點工（每工）' }))
    expect(screen.getByRole('textbox')).toHaveValue('150000')
    expect(screen.getByRole('button', { name: '存工錢' })).toBeDisabled()
  })

  it('leaves the pay field empty without history and keeps save disabled until an amount is typed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        String(input).includes('/day-reminders') ? json({ crews: [crew(2, '泥作', '', '')], appointments: [] }) : json({ last: null }),
      ),
    )
    renderBlock()
    fireEvent.click(await screen.findByRole('button', { name: '泥作師傅：還沒講好工錢 填上' }))
    expect(screen.getByRole('textbox')).toHaveValue('')
    expect(screen.getByRole('button', { name: '存工錢' })).toBeDisabled()
    expect(fetch).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.getByText('還沒講好工錢')).toBeInTheDocument()
  })

  it('offers a new time instead of a reminder for a visit that was called off', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    vi.stubGlobal('fetch', vi.fn(() => json({ crews: [], appointments: [{ ...reminders.appointments[0], moving: true }] })))
    renderBlock()
    expect(await screen.findByText('1 個約要改時間')).toBeInTheDocument()
    expect(screen.queryByText(/沒提醒/)).toBeNull()
    expect(screen.getByRole('link', { name: '和王宅 業主約新時間', hidden: true })).toHaveAttribute('href', '/cases/1?tab=visits&visit=5')
    expect(screen.queryByRole('link', { name: /LINE|撥打/, hidden: true })).toBeNull()
  })
})
