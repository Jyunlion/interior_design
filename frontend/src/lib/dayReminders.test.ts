import { afterEach, describe, expect, it } from 'vitest'
import type { AppointmentReminder, CrewReminder } from '../api/types.ts'
import { appointmentReminderMessage, crewReminderMessage, loadReminded, saveReminded } from './dayReminders.ts'

const crew: CrewReminder = {
  id: 7,
  caseId: 1,
  caseName: '王宅',
  caseAddress: '台北市信義路 1 號',
  siteRules: '',
  trade: '水電',
  crewName: '阿明',
  crewPhone: '',
  startsOn: '2026-12-14',
  endsOn: '2026-12-14',
  note: '',
  confirmedAt: null,
  confirmedBy: '',
  doneAt: null,
  doneBy: '',
  doneNote: '',
  unfinished: [],
  photoIds: [],
  reschedule: null,
  agreedPay: null, sundayWork: false,
  claimedPay: 0,
  shareToken: 'crew-token',
  work: [],
}

const appointment: AppointmentReminder = {
  id: 3,
  caseId: 1,
  caseName: '王宅',
  agreed: false, reply: null,
  createdAt: '2026-12-01T00:00:00Z',
  startsOn: '2026-12-14',
  startsAt: '10:00',
  title: '丈量',
  place: '',
  note: '',
  clientName: '王大明',
  clientPhone: '',
  caseAddress: '台北市信義路 1 號',
  progressToken: 'progress-token',
}

describe('day reminders', () => {
  afterEach(() => localStorage.clear())

  it('remembers who was reminded today and forgets earlier days', () => {
    saveReminded('2026-12-12', ['crew-1'])
    saveReminded('2026-12-13', ['crew-7', 'appointment-3'])

    expect(loadReminded('2026-12-13')).toEqual(['crew-7', 'appointment-3'])
    expect(loadReminded('2026-12-12')).toEqual([])
  })

  it('ignores a broken stored value', () => {
    localStorage.setItem('reminded:2026-12-13', '{oops')
    expect(loadReminded('2026-12-13')).toEqual([])
  })

  it('reuses the crew arrival and appointment wording with their links', () => {
    const crewText = crewReminderMessage(crew, 'abc')
    expect(crewText).toContain('阿明師傅您好')
    expect(crewText).toContain(`施工圖和確認進場：${window.location.origin}/s/abc`)

    const clientText = appointmentReminderMessage(appointment, 'xyz')
    expect(clientText).toContain('王大明您好')
    expect(clientText).toContain('地點：台北市信義路 1 號')
    expect(clientText).toContain(`${window.location.origin}/s/xyz`)
  })

  it('lists the crew work items without prices, at most eight', () => {
    const item = (index: number) => ({
      key: `quote:1:${index}`,
      name: `項目${index}`,
      brandModel: '',
      unit: '處',
      quantityMilli: 2000,
      note: '',
      changeOrderNumber: 0,
      changeOrderTitle: '',
      changeOrderReason: '',
      approvedOn: '',
    })
    const text = crewReminderMessage({ ...crew, work: Array.from({ length: 10 }, (_, index) => item(index + 1)) }, 'abc')
    expect(text).toContain('地址：台北市信義路 1 號\n施工項目：項目1 2處、')
    expect(text).toContain('項目8 2處 等 10 項')
    expect(text).not.toContain('項目9')
    expect(text).not.toContain('NT$')
    expect(crewReminderMessage(crew, 'abc')).not.toContain('施工項目')
  })
})
