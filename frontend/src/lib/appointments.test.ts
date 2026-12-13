import { describe, expect, it } from 'vitest'
import { appointmentDayLabel, appointmentMessage, appointmentWhen, upcomingAppointments } from './appointments.ts'

const base = { startsOn: '2026-12-19', startsAt: '', title: '丈量', place: '', note: '' }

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
    expect(appointmentMessage(caseData, { ...base, startsAt: '09:30', note: '請帶鑰匙' }, 'https://x/s/abc')).toBe(
      '王小姐您好，提醒您「王宅」有一個需要您親自到場的行程：\n日期：12/19（六） 09:30\n事項：丈量\n地點：台北市信義路 1 號\n備註：請帶鑰匙\n所有到場行程與施工進度都在這裡：\nhttps://x/s/abc',
    )
    expect(appointmentMessage({ ...caseData, address: '' }, { ...base, place: '冠軍建材' }, '')).toBe(
      '王小姐您好，提醒您「王宅」有一個需要您親自到場的行程：\n日期：12/19（六）\n事項：丈量\n地點：冠軍建材',
    )
  })
})
