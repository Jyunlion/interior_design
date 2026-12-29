import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Appointment, AwayPeriod, Case } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { settleEffects } from '../../test/settle.ts'
import ClientAppointments from './ClientAppointments.tsx'
import { findRowMenu, pickFromRowMenu } from '../../test/rowMenu.ts'
import { formatDay, formatDayRange, addDays } from '../../lib/dateText.ts'

const caseData = { id: 3, name: '王宅', clientName: '王小姐', address: '台北市信義路 1 號' } as Case

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function stubApi(initial: Appointment[], initialToken: string, away: AwayPeriod[] = []) {
  let appointments = initial
  let token = initialToken
  const requests: { method: string; url: string; body?: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      const url = String(input)
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      requests.push({ method, url, body })
      if (url.endsWith('/away-periods')) {
        return Promise.resolve(jsonResponse(away))
      }
      if (method === 'POST' && url.endsWith('/appointments')) {
        const created = { ...body, id: 9, caseId: 3, caseName: '王宅', createdAt: '' }
        token = 'tok123'
        appointments = [...appointments, created]
        return Promise.resolve(jsonResponse(created, 201))
      }
      if (method === 'POST' && url.endsWith('/reschedule/accept')) {
        appointments = appointments.map((a) => (a.reply ? { ...a, startsOn: a.reply.startsOn, reply: null } : a))
        return Promise.resolve(jsonResponse(appointments[0]))
      }
      if (url.endsWith('/sent')) {
        appointments = appointments.map((a) => ({ ...a, sentAt: method === 'POST' ? '2026-12-10T06:05:00Z' : undefined }))
        return Promise.resolve(jsonResponse(appointments[0]))
      }
      if (method === 'PUT') {
        appointments = appointments.map((a) => ({ ...a, ...body }))
        return Promise.resolve(jsonResponse(appointments[0]))
      }
      return Promise.resolve(jsonResponse({ appointments, progressToken: token }))
    }),
  )
  return requests
}

describe('ClientAppointments', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('opens with the first meeting already chosen when the next step sends her here', async () => {
    stubApi([], '')
    render(<ClientAppointments caseData={caseData} asked="meet" />)
    expect(await screen.findByRole('button', { name: '見面' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('textbox', { name: '要業主到場做什麼' })).toHaveValue('見面')
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    fireEvent.click(screen.getByRole('button', { name: '＋ 新增' }))
    expect(screen.getByRole('textbox', { name: '要業主到場做什麼' })).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    fireEvent.click(screen.getByRole('button', { name: '＋ 選材' }))
    expect(screen.getByRole('textbox', { name: '要業主到場做什麼' })).toHaveValue('選材')
    expect(screen.queryByRole('group', { name: '約業主到場' })).not.toBeInTheDocument()
  })

  it('adds an appointment with a quick-pick title and asks for the time by LINE in one tap', async () => {
    const today = todayInTaipei()
    const past = { id: 1, caseId: 3, caseName: '王宅', createdAt: '', startsOn: addDays(today, -3), startsAt: '', title: '丈量', place: '', note: '', agreed: false, reply: null }
    const requests = stubApi([past], '')
    const onChanged = vi.fn()
    render(<ClientAppointments caseData={caseData} onChanged={onChanged} />)

    const section = await screen.findByRole('region', { name: '業主到場' })
    expect(await within(section).findByRole('button', { name: '顯示已過的行程（1）' })).toBeTruthy()
    expect(within(section).queryByText('丈量')).toBeNull()

    fireEvent.click(within(section).getByRole('button', { name: '＋ 新增' }))
    fireEvent.click(within(section).getByRole('button', { name: '選材' }))
    fireEvent.click(within(section).getByRole('button', { name: '明天' }))
    fireEvent.change(within(section).getByLabelText('時間（選填）'), { target: { value: '14:00' } })
    fireEvent.change(within(section).getByLabelText('地點（選填，不填就是案場）'), { target: { value: '冠軍建材' } })
    fireEvent.click(within(section).getByRole('button', { name: '加入行程' }))

    expect(await within(section).findByText('地點：冠軍建材')).toBeTruthy()
    expect(within(section).getByRole('status').textContent).toBe(`已加入 ${formatDay(addDays(today, 1))} 14:00 選材`)
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(requests.find((r) => r.method === 'POST')?.body).toEqual({ startsOn: addDays(today, 1), startsAt: '14:00', title: '選材', place: '冠軍建材', note: '', agreed: false })

    const line = await within(section).findByRole('link', { name: '傳 LINE 約時間' })
    const text = decodeURIComponent(line.getAttribute('href')?.split('text=')[1] ?? '')
    expect(text).toContain('王小姐您好，想跟您約「王宅」選材的時間：')
    expect(text).toContain('事項：選材')
    expect(text).toContain('地點：冠軍建材')
    expect(text).toContain('/s/tok123')
    expect(text).toContain('請在連結裡按「可以到」或「想改時間」')
    expect(within(section).getByText('還沒傳給業主')).toBeTruthy()

    fireEvent.click(within(section).getByRole('button', { name: '顯示已過的行程（1）' }))
    expect(within(section).getAllByText('還沒傳給業主')).toHaveLength(1)
  })

  it('says when the time was sent, takes it back, and asks where to meet when only the district is known', async () => {
    const today = todayInTaipei()
    const visit = { id: 9, caseId: 3, caseName: '王宅', createdAt: '', startsOn: addDays(today, 3), startsAt: '', title: '見面', place: '', note: '', agreed: false, reply: null }
    const requests = stubApi([visit], 'tok')
    render(<ClientAppointments caseData={{ ...caseData, address: '板橋' }} />)
    fireEvent.click(await screen.findByRole('link', { name: '傳 LINE 約時間' }))
    expect(await screen.findByText('已傳 12/10 14:05，還沒回覆')).toBeVisible()
    expect(screen.getByRole('link', { name: '傳 LINE 提醒' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '其實還沒傳' }))
    expect(await screen.findByText('還沒傳給業主')).toBeVisible()

    fireEvent.change(screen.getByLabelText('見面約在哪裡'), { target: { value: '文化路星巴克' } })
    fireEvent.click(screen.getByRole('button', { name: '存' }))
    expect(await screen.findByText('地點：文化路星巴克')).toBeVisible()
    expect(screen.queryByLabelText('見面約在哪裡')).toBeNull()
    expect(requests.find(({ method }) => method === 'PUT')?.body).toMatchObject({ place: '文化路星巴克', startsOn: visit.startsOn })
  })

  it('shows a visit saved on a day that has passed', async () => {
    const yesterday = addDays(todayInTaipei(), -1)
    stubApi([], '')
    render(<ClientAppointments caseData={caseData} />)
    const section = await screen.findByRole('region', { name: '業主到場' })
    fireEvent.click(within(section).getByRole('button', { name: '＋ 新增' }))
    fireEvent.click(within(section).getByRole('button', { name: '選材' }))
    fireEvent.change(within(section).getByLabelText(/^日期/), { target: { value: yesterday } })
    fireEvent.click(within(section).getByRole('button', { name: '加入行程' }))
    expect(await within(section).findByRole('button', { name: '隱藏已過的行程' })).toBeTruthy()
    expect(within(section).getByText('選材')).toBeTruthy()
  })

  it('約的那天自己不在就提醒，業主想改到那天也提醒，都不擋', async () => {
    const today = todayInTaipei()
    const away = [{ id: 1, startsOn: addDays(today, 1), endsOn: addDays(today, 8), note: '回診' }]
    const range = formatDayRange(away[0].startsOn, away[0].endsOn)
    const asked = { id: 5, caseId: 3, caseName: '王宅', createdAt: '', startsOn: addDays(today, 2), startsAt: '', title: '驗收', place: '', note: '', agreed: false, reply: { status: 'reschedule' as const, by: '王小姐', at: '', startsOn: addDays(today, 8), startsAt: '', message: '' } }
    const requests = stubApi([asked], 'tok', away)
    render(<ClientAppointments caseData={caseData} />)
    expect(await screen.findByText(`${range}你不在。`)).toBeVisible()
    expect(screen.getByRole('button', { name: '改成這個時間' })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: '＋ 新增' }))
    fireEvent.click(screen.getByRole('button', { name: '選材' }))
    await settleEffects()
    expect(screen.getAllByText(`${range}你不在。`)).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '明天' }))
    expect(screen.getAllByText(`${range}你不在。`)).toHaveLength(2)
    expect(screen.queryByText(/回診/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '加入行程' }))
    await waitFor(() => expect(requests.find(({ method }) => method === 'POST')?.body).toMatchObject({ startsOn: addDays(today, 1) }))
  })

  it('keeps a visit just added when the first list answers after the reload', async () => {
    const added = { id: 9, caseId: 3, caseName: '王宅', createdAt: '', startsOn: addDays(todayInTaipei(), 1), startsAt: '', title: '選材', place: '', note: '', agreed: true, reply: null }
    const lists: ((appointments: Appointment[]) => void)[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
        String(input).endsWith('/away-periods')
          ? Promise.resolve(jsonResponse([]))
          : init?.method === 'POST'
          ? Promise.resolve(jsonResponse(added, 201))
          : new Promise<Response>((resolve) => lists.push((appointments) => resolve(jsonResponse({ appointments, progressToken: '' })))),
      ),
    )
    render(<ClientAppointments caseData={caseData} />)
    fireEvent.click(screen.getByRole('button', { name: '＋ 新增' }))
    fireEvent.click(screen.getByRole('button', { name: '選材' }))
    fireEvent.click(screen.getByRole('button', { name: '明天' }))
    fireEvent.click(screen.getByRole('button', { name: '加入行程' }))
    await waitFor(() => expect(lists).toHaveLength(2))
    lists[1]([added])
    expect(await screen.findByText('已約好')).toBeInTheDocument()
    lists[0]([])
    await settleEffects()
    expect(screen.getByText('已約好')).toBeInTheDocument()
  })

  it('records an appointment already agreed with the client without asking for a reply', async () => {
    const today = todayInTaipei()
    const requests = stubApi([], '')
    render(<ClientAppointments caseData={caseData} />)
    const section = await screen.findByRole('region', { name: '業主到場' })
    fireEvent.click(within(section).getByRole('button', { name: '＋ 新增' }))
    fireEvent.click(within(section).getByRole('button', { name: '選材' }))
    fireEvent.click(within(section).getByLabelText('已經跟業主約好了'))
    fireEvent.click(within(section).getByRole('button', { name: '明天' }))
    fireEvent.click(within(section).getByRole('button', { name: '加入行程' }))
    expect(await within(section).findByText('已約好')).toBeTruthy()
    expect(requests.find((r) => r.method === 'POST')?.body).toMatchObject({ startsOn: addDays(today, 1), agreed: true })
    expect(within(section).queryByText('業主還沒回覆')).toBeNull()
    const text = decodeURIComponent(within(section).getByRole('link', { name: '傳 LINE 提醒' }).getAttribute('href') ?? '')
    expect(text).toContain('事項：選材')
    expect(text).not.toContain('可以到')
  })

  it('asks for a reply again when an agreed appointment moves, unless the designer ticks it again', async () => {
    const today = todayInTaipei()
    stubApi([{ id: 1, caseId: 3, caseName: '王宅', createdAt: '', startsOn: addDays(today, 4), startsAt: '14:00', title: '初次見面', place: '', note: '', agreed: true, reply: null }], 'tok')
    render(<ClientAppointments caseData={caseData} />)
    const section = await screen.findByRole('region', { name: '業主到場' })
    await findRowMenu('初次見面')
    pickFromRowMenu('修改')
    const tick = within(section).getByLabelText('已經跟業主約好了')
    expect(tick).toBeChecked()
    fireEvent.change(within(section).getByLabelText('時間（選填）'), { target: { value: '15:00' } })
    expect(tick).not.toBeChecked()
    expect(within(section).getByText('時間改了，要再請業主確認；已經講好就勾起來。')).toBeTruthy()
    fireEvent.click(tick)
    expect(tick).toBeChecked()
  })

  it('shows client replies and moves the appointment to the requested date in one tap', async () => {
    const today = todayInTaipei()
    const base = { caseId: 3, caseName: '王宅', createdAt: '', startsAt: '09:30', place: '', note: '', agreed: false }
    const requested = addDays(today, 6)
    const requests = stubApi(
      [
        { ...base, id: 1, startsOn: addDays(today, 2), title: '丈量', reply: { status: 'ok', by: '王太太', at: '', startsOn: '', startsAt: '', message: '' } },
        { ...base, id: 2, startsOn: addDays(today, 3), title: '選材', reply: { status: 'reschedule', by: '王太太', at: '', startsOn: requested, startsAt: '', message: '那天要上班' } },
      ],
      'tok',
    )
    render(<ClientAppointments caseData={caseData} />)
    const section = await screen.findByRole('region', { name: '業主到場' })
    expect(await within(section).findByText(/業主 王太太 已回覆可以到/)).toBeTruthy()
    expect(within(section).getByText(/業主 王太太 已請求改到/)).toBeTruthy()
    expect(within(section).getByText('「那天要上班」')).toBeTruthy()
    expect(within(section).getAllByRole('button', { name: '改成這個時間' })).toHaveLength(1)
    expect(within(section).getByText('業主可以到')).toBeTruthy()
    expect(within(section).getByText('業主想改時間')).toBeTruthy()
    const okLine = within(section).getAllByRole('link', { name: '傳 LINE 提醒' })[0]
    expect(decodeURIComponent(okLine.getAttribute('href') ?? '')).not.toContain('可以到')

    fireEvent.click(within(section).getByRole('button', { name: '改成這個時間' }))
    await vi.waitFor(() => expect(within(section).queryByText(/已請求改到/)).toBeNull())
    expect(within(section).getByText('還沒傳給業主')).toBeTruthy()
    expect(requests.some((r) => r.method === 'POST' && r.url.endsWith('/appointments/2/reschedule/accept'))).toBe(true)
  })

  it('stops reminding once the client was told the time changes, and offers a new time', async () => {
    const day = addDays(todayInTaipei(), 5)
    const visit = { id: 4, caseId: 3, caseName: '王宅', createdAt: '', startsOn: day, startsAt: '10:00', title: '丈量', place: '', note: '', agreed: true, reply: null, moving: true }
    stubApi([visit], 'tok')
    render(<ClientAppointments caseData={caseData} />)
    expect(await screen.findByText('已告訴對方要改時間')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '傳 LINE 提醒' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '約新時間' }))
    expect(screen.getByText(/已經告訴業主這個時間要改/)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: '已經跟業主約好了' })).not.toBeChecked()
  })

  it('opens the visit that needs a new time when the home page sends her here', async () => {
    const visit = { id: 4, caseId: 3, caseName: '王宅', createdAt: '', startsOn: addDays(todayInTaipei(), 5), startsAt: '10:00', title: '丈量', place: '', note: '', agreed: false, reply: null, moving: true }
    stubApi([visit], 'tok')
    render(<ClientAppointments caseData={caseData} asked={String(4)} />)
    expect(await screen.findByRole('textbox', { name: '要業主到場做什麼' })).toHaveValue('丈量')
  })
})
