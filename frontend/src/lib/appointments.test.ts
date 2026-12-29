import { describe, expect, it } from 'vitest'
import { appointmentMessage, appointmentReplyMessage, appointmentReplyState, appointmentWhen, lacksExactPlace, replyDateChips, replyStatusText, rescheduledTime } from './appointments.ts'
import { appointmentDayLabel, upcomingAppointments } from './appointmentDays.ts'

const base = { startsOn: '2026-12-19', startsAt: '', title: '丈量', place: '', note: '', agreed: false }

describe('appointments', () => {
  it('formats date with weekday and optional time', () => {
    expect(appointmentWhen(base)).toBe('12/19（六）')
    expect(appointmentWhen({ ...base, startsAt: '14:00' })).toBe('12/19（六） 14:00')
  })

  it('labels today and tomorrow', () => {
    expect(appointmentDayLabel('2026-12-13', '2026-12-13')).toBe('今天')
    expect(appointmentDayLabel('2026-12-14', '2026-12-13')).toBe('明天')
    expect(appointmentDayLabel('2026-12-19', '2026-12-13')).toBe('')
  })

  it('keeps today and later only', () => {
    const list = [{ ...base, startsOn: '2026-12-12' }, { ...base, startsOn: '2026-12-13' }, base]
    expect(upcomingAppointments(list, '2026-12-13').map((item) => item.startsOn)).toEqual(['2026-12-13', '2026-12-19'])
  })

  it('builds a LINE reminder with place falling back to the case address', () => {
    const caseData = { name: '王宅', clientName: '王小姐', address: '台北市信義路 1 號' }
    expect(appointmentMessage(caseData, { ...base, startsAt: '09:30', note: '請帶鑰匙', sentAt: '2026-12-10T02:00:00Z' }, 'https://x/s/abc')).toBe(
      '王小姐您好，提醒您「王宅」有一個需要您親自到場的行程：\n日期：12/19（六） 09:30\n事項：丈量\n地點：台北市信義路 1 號\n備註：請帶鑰匙\n所有到場行程與施工進度都在這裡：\nhttps://x/s/abc\n方便的話請在連結裡按「可以到」或「想改時間」回覆我，謝謝！',
    )
    expect(appointmentMessage({ ...caseData, address: '' }, { ...base, place: '冠軍建材' }, '')).toBe(
      '王小姐您好，想跟您約「王宅」丈量的時間：\n日期：12/19（六）\n事項：丈量\n地點：冠軍建材\n這個時間可以的話回我一聲，不方便我們再改，謝謝！',
    )
  })

  it('asks for a reply on the link only until the client replied', () => {
    const caseData = { name: '王宅', clientName: '', address: '' }
    const replied = { status: 'ok' as const, by: '王太太', at: '', startsOn: '', startsAt: '', message: '' }
    expect(appointmentMessage(caseData, { ...base, reply: null }, 'https://x/s/abc')).toContain('按「可以到」或「想改時間」')
    expect(appointmentMessage(caseData, { ...base, reply: replied }, 'https://x/s/abc')).not.toContain('可以到')
    expect(appointmentMessage(caseData, { ...base, reply: { ...replied, status: 'reschedule' } }, 'https://x/s/abc')).not.toContain('可以到')
  })

  it('labels the reply state for the designer', () => {
    const waiting = { reply: null, agreed: false }
    expect(appointmentReplyState(waiting)).toEqual({ label: '還沒傳給業主', tone: 'none' })
    expect(appointmentReplyState({ ...waiting, sentAt: '2026-12-10T06:05:00Z' }).label).toMatch(/^已傳 12\/10 14:05，還沒回覆$/)
    expect(appointmentReplyState({ ...waiting, sentAt: '2026-12-10T06:05:00Z', seenAt: '2026-12-10T07:00:00Z' }).label).toBe('業主看過，還沒回覆')
    expect(appointmentReplyState({ ...waiting, sendUnknown: true })).toEqual({ label: '業主還沒回覆', tone: 'none' })
    expect(appointmentReplyState({ reply: null, agreed: true })).toEqual({ label: '已約好', tone: 'ok' })
    expect(appointmentReplyState({ reply: { status: 'ok' }, agreed: false })).toEqual({ label: '業主可以到', tone: 'ok' })
    expect(appointmentReplyState({ reply: { status: 'reschedule' }, agreed: true })).toEqual({ label: '業主想改時間', tone: 'reschedule' })
  })
})

describe('lacksExactPlace', () => {
  it('asks only when there is nowhere to drive to', () => {
    expect(['', '板橋', '新北市板橋區', ' 台中 '].map(lacksExactPlace)).toEqual([true, true, true, true])
    expect(['台北市信義路 1 號', '板橋文化路', '板橋區遠雄大未來社區', '信義路三段'].map(lacksExactPlace)).toEqual([false, false, false, false])
  })
})

describe('appointment replies', () => {
  const reply = { status: 'reschedule' as const, by: '王太太', at: '', startsOn: '2026-12-22', startsAt: '', message: '' }

  it('offers quick dates relative to today and the appointment', () => {
    expect(replyDateChips({ startsOn: '2026-12-19' }, '2026-12-13')).toEqual([
      { label: '明天', value: '2026-12-14' },
      { label: '後天', value: '2026-12-15' },
      { label: '這個週末', value: '2026-12-19' },
      { label: '晚一週', value: '2026-12-26' },
    ])
    expect(replyDateChips({ startsOn: '2026-12-19' }, '2026-12-19')[2].value).toBe('2026-12-26')
  })

  it('describes the reply status', () => {
    expect(replyStatusText(null)).toBe('')
    expect(replyStatusText({ ...reply, status: 'ok', startsOn: '' })).toBe('已回覆可以到')
    expect(replyStatusText({ ...reply, startsAt: '14:00' })).toBe('已請求改到 12/22（二） 14:00')
  })

  it('keeps the original time when the client gave none', () => {
    expect(rescheduledTime({ startsAt: '09:30' }, reply)).toEqual({ startsOn: '2026-12-22', startsAt: '09:30' })
    expect(rescheduledTime({ startsAt: '09:30' }, { ...reply, startsAt: '15:00' })).toEqual({ startsOn: '2026-12-22', startsAt: '15:00' })
  })

  it('builds LINE replies for the client', () => {
    const appointment = { title: '選材', startsOn: '2026-12-19', startsAt: '09:30' }
    expect(appointmentReplyMessage({ name: '王宅' }, appointment, reply, true)).toBe('王太太您好，「王宅」的選材已改到 12/22（二） 09:30，到時見！')
    expect(appointmentReplyMessage({ name: '王宅' }, appointment, { ...reply, by: ' ' }, false)).toBe(
      '您好，收到您想把「王宅」的選材改到 12/22（二），我確認後再跟您說。',
    )
  })
})
