import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShareAppointment } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { SignerNameContext } from '../../lib/signerName.ts'
import OnsiteAppointments from './OnsiteAppointments.tsx'
import { addDays, formatDay } from '../../lib/dateText.ts'

const noop = () => undefined

function appointment(patch: Partial<ShareAppointment>): ShareAppointment {
  return { id: 1, startsOn: todayInTaipei(), startsAt: '', title: '丈量', place: '', note: '', agreed: false, reply: null, ...patch }
}

describe('OnsiteAppointments', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists today and later only, with the place defaulting to the site', () => {
    const today = todayInTaipei()
    render(
      <OnsiteAppointments
        token="tok"
        onUpdated={noop}
        appointments={[
          appointment({ id: 1, startsOn: addDays(today, -1), title: '已過的丈量' }),
          appointment({ id: 2, startsOn: today, startsAt: '10:00', title: '水電確認', note: '請留人開門' }),
          appointment({ id: 3, startsOn: addDays(today, 5), title: '選材', place: '冠軍建材' }),
        ]}
      />,
    )
    const section = screen.getByRole('region', { name: '需要您到場' })
    expect(within(section).queryByText('已過的丈量')).toBeNull()
    expect(within(section).queryByRole('button', { name: '可以到' })).toBeNull()
    expect(within(section).getAllByRole('link', { name: '還沒回覆，到上面回覆' })).toHaveLength(2)
    expect(within(section).getByText('今天')).toBeTruthy()
    expect(within(section).getByText('地點：案場')).toBeTruthy()
    expect(within(section).getByText('地點：冠軍建材')).toBeTruthy()
    expect(within(section).getByText('請留人開門')).toBeTruthy()
    expect(within(section).getByRole('link', { name: '把「選材」加入行事曆' })).toHaveAttribute('href', '/api/share/tok/appointments/3/calendar.ics')
    expect(within(section).queryByRole('link', { name: '把「已過的丈量」加入行事曆' })).toBeNull()
  })

  it('改時間不提供設計師不在的日子，自己選到會先說', () => {
    const today = todayInTaipei()
    const daysAway = [{ startsOn: addDays(today, 1), endsOn: addDays(today, 1) }]
    render(<OnsiteAppointments token="tok" onUpdated={noop} appointments={[appointment({ startsOn: addDays(today, 3), agreed: true, daysAway })]} />)
    fireEvent.click(screen.getByRole('button', { name: '想改時間' }))
    expect(screen.queryByRole('button', { name: '明天' })).toBeNull()
    expect(screen.getByRole('button', { name: '後天' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('想改的日期'), { target: { value: daysAway[0].startsOn } })
    expect(screen.getByText(`設計師 ${formatDay(daysAway[0].startsOn)}不在，請改選別天。只有這天方便也可以送出，設計師會再跟您說。`)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('想改的日期'), { target: { value: addDays(today, 4) } })
    expect(screen.queryByText(/設計師 .*不在/)).toBeNull()
  })

  it('tells LINE users to open the default browser but still offers the calendar link', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36 Line/14.19.1/IAB')
    render(<OnsiteAppointments token="tok" onUpdated={noop} appointments={[appointment({ id: 4, title: '驗收' })]} />)
    expect(screen.getByRole('link', { name: '把「驗收」加入行事曆' })).toHaveAttribute('href', '/api/share/tok/appointments/4/calendar.ics')
    expect(screen.getByText('LINE 裡無法直接加入行事曆，請點右上角「⋯」選「以預設瀏覽器開啟」')).toBeInTheDocument()
    vi.restoreAllMocks()
  })

  it('shows no LINE hint in a normal browser', () => {
    render(<OnsiteAppointments token="tok" onUpdated={noop} appointments={[appointment({ id: 4, title: '驗收' })]} />)
    expect(screen.queryByText(/以預設瀏覽器開啟/)).toBeNull()
  })

  it('renders nothing without upcoming appointments', () => {
    const { container } = render(<OnsiteAppointments token="tok" onUpdated={noop} appointments={[]} />)
    expect(container.innerHTML).toBe('')
  })

  it('shows an agreed appointment as arranged and only offers to change it', () => {
    render(<OnsiteAppointments token="tok" onUpdated={noop} appointments={[appointment({ agreed: true })]} />)
    expect(screen.getByRole('status')).toHaveTextContent('已經約好這個時間')
    expect(screen.queryByRole('button', { name: '可以到' })).toBeNull()
    expect(screen.queryByLabelText('您的姓名')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '想改時間' }))
    expect(screen.getByLabelText('您的姓名')).toBeInTheDocument()
  })

  it('sends a reschedule request with a quick date and shows the reply status', async () => {
    const today = todayInTaipei()
    const requests: { url: string; body: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        requests.push({ url: String(input), body: JSON.parse(String(init?.body)) })
        return Promise.resolve(new Response(JSON.stringify({ kind: 'progress' }), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    const onUpdated = vi.fn()
    render(<OnsiteAppointments token="tok" onUpdated={onUpdated} appointments={[appointment({ id: 7, startsOn: addDays(today, 3), title: '選材', agreed: true })]} />)

    fireEvent.click(screen.getByRole('button', { name: '想改時間' }))
    const form = screen.getByRole('form', { name: '想改時間：選材' })
    fireEvent.click(within(form).getByRole('button', { name: '明天' }))
    fireEvent.change(within(form).getByLabelText('時間（選填）'), { target: { value: '14:00' } })
    fireEvent.change(within(form).getByLabelText('想說的話（選填）'), { target: { value: '那天要上班' } })
    fireEvent.click(within(form).getByRole('button', { name: '送出想改的時間' }))
    expect(await within(form).findByText('請輸入您的姓名')).toBeTruthy()
    fireEvent.change(within(form).getByLabelText('您的姓名'), { target: { value: '王太太' } })
    fireEvent.click(within(form).getByRole('button', { name: '送出想改的時間' }))

    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(requests[0]).toEqual({
      url: '/api/share/tok/appointments/7/reply',
      body: { name: '王太太', status: 'reschedule', startsOn: addDays(today, 1), startsAt: '14:00', message: '那天要上班', seen: [] },
    })
  })

  it('shows the current reply and lets the client change it', async () => {
    const today = todayInTaipei()
    const reply = { status: 'reschedule' as const, by: '王太太', at: '', startsOn: addDays(today, 4), startsAt: '', message: '週末方便' }
    const requests: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        requests.push(JSON.parse(String(init?.body)))
        return Promise.resolve(new Response(JSON.stringify({ kind: 'progress' }), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <SignerNameContext.Provider value={{ initial: '王太太', remember: noop }}>
        <OnsiteAppointments token="tok" onUpdated={noop} appointments={[appointment({ startsOn: addDays(today, 2), reply })]} />
      </SignerNameContext.Provider>,
    )
    expect(screen.getByRole('status').textContent).toContain(`等設計師確認 ${formatDay(addDays(today, 4))}`)
    expect(screen.getByText('「週末方便」')).toBeTruthy()
    expect(screen.getByRole('button', { name: '改提其他時間' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '可以到' })).toBeNull()
    const original = screen.getByRole('button', { name: `${formatDay(addDays(today, 2))} 也可以到` })
    expect(original).toHaveClass('button--secondary')
    fireEvent.click(original)
    await vi.waitFor(() => expect(requests).toEqual([{ name: '王太太', status: 'ok', startsOn: '', startsAt: '', message: '', seen: [] }]))
  })

  it('does not ask the client to come on a day the designer said will change', () => {
    render(<OnsiteAppointments token="tok" onUpdated={noop} appointments={[appointment({ startsOn: addDays(todayInTaipei(), 2), agreed: true, moving: true })]} />)
    expect(screen.getByRole('status')).toHaveTextContent('這個時間要改，設計師會再跟您約')
    expect(screen.queryByRole('button', { name: '可以到' })).toBeNull()
    expect(screen.queryByRole('link', { name: /加入行事曆/ })).toBeNull()
    expect(screen.getByRole('button', { name: '告訴設計師哪天方便' })).toBeInTheDocument()
  })
})
