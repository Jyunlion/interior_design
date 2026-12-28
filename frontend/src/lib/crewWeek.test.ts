import { describe, expect, it } from 'vitest'
import type { CrewWeekPerson, CrewWeekVisit } from '../api/types.ts'
import { comingMonday, thisMonday, weekPlanTime } from './crewWeek.ts'
import { afterSending, crewWeekMessage, personStatus, weekPlanCovers } from './crewWeekSend.ts'

const week = { from: '2026-12-28', to: '2027-01-03' }
const today = '2026-12-26'

function visit(extra: Partial<CrewWeekVisit> = {}): CrewWeekVisit {
  return { id: 1, caseId: 3, caseName: '王宅', caseAddress: '台北市信義路 1 號', trade: '水電', workHours: '', offDays: [], startsOn: '2026-12-28', endsOn: '2026-12-30', state: 'unsent', sentAt: null, seenAt: null, shareToken: 'visit-1', ...extra }
}

function person(visits: CrewWeekVisit[], extra: Partial<CrewWeekPerson> = {}): CrewWeekPerson {
  return { key: 'contact-1', name: '阿明', phone: '', contactId: 1, scheduleToken: 'schedule', state: 'unsent', sentAt: null, visits, ...extra }
}

describe('week', () => {
  it('runs from Monday to Sunday and is planned from Friday on', () => {
    expect(['2026-12-21', '2026-12-25', '2026-12-27'].map(thisMonday)).toEqual(['2026-12-21', '2026-12-21', '2026-12-21'])
    expect(['2026-12-21', '2026-12-27', '2026-12-28'].map(comingMonday)).toEqual(['2026-12-28', '2026-12-28', '2027-01-04'])
    expect(['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'].map(weekPlanTime)).toEqual([false, true, true, true, false])
  })
})

describe('crewWeekMessage', () => {
  it('puts every site in one message with the schedule link', () => {
    const second = visit({ id: 2, caseName: '林宅', caseAddress: '', trade: '清潔工程', startsOn: '2027-01-02', endsOn: '2027-01-02', workHours: '平日 9:00～17:00', offDays: [{ date: '2027-01-01', reason: '元旦' }] })
    expect(crewWeekMessage(person([visit(), second]), week, today)).toBe(
      [
        '阿明師傅您好，這是您 12/28～1/3 的進場行程：',
        '1. 「王宅」水電工程 12/28（一）～12/30（三）',
        '地址：台北市信義路 1 號',
        '2. 「林宅」清潔工程 1/2（六）',
        '可施工時間：平日 9:00～17:00',
        '這段期間不能施工：1/1（五）元旦',
        `麻煩打開連結按確認：${window.location.origin}/s/schedule`,
        '有排不過來的再跟我說，謝謝！',
      ].join('\n'),
    )
  })

  it('uses the entry link when the crew is not in the directory, one per visit when there are more', () => {
    const stranger = { contactId: undefined, scheduleToken: '' }
    expect(crewWeekMessage(person([visit()], stranger), week, today)).toContain(`麻煩打開連結按確認：${window.location.origin}/s/visit-1`)
    const both = crewWeekMessage(person([visit(), visit({ id: 2, shareToken: 'visit-2' })], stranger), week, today)
    expect(both.match(/確認進場：\S+/g)).toEqual([`確認進場：${window.location.origin}/s/visit-1`, `確認進場：${window.location.origin}/s/visit-2`])
    expect(both).not.toContain('麻煩打開連結')
  })

  it('names the old date after a change and stops asking what is confirmed', () => {
    const moved = visit({ state: 'changed', before: { startsOn: '2026-12-27', endsOn: '2026-12-29' } })
    const message = crewWeekMessage(person([moved, visit({ id: 2, caseName: '林宅', state: 'confirmed' })], { state: 'changed' }), week, today)
    expect(message).toContain('進場日期有改，麻煩再看一次')
    expect(message).toContain('「王宅」水電工程進場日期改了：原本 12/27（日）～12/29（二），改成 12/28（一）～12/30（三）')
    expect(message).toContain('「林宅」水電工程 12/28（一）～12/30（三）（您已確認）')
    expect(crewWeekMessage(person([visit({ state: 'confirmed' })]), week, today)).toContain('行程都在連結裡')
  })
})

describe('after sending', () => {
  it('waits for the crew, and says when they looked without confirming', () => {
    const sent = afterSending(person([visit(), visit({ id: 2, state: 'confirmed' })]), '2026-12-26T10:00:00Z')
    expect([sent.state, sent.visits.map(({ state }) => state)]).toEqual(['sent', ['sent', 'confirmed']])
    expect(personStatus(sent)).toMatch(/已傳，還沒確認$/)
    expect(personStatus({ ...sent, visits: sent.visits.map((each) => ({ ...each, seenAt: '2026-12-26T11:00:00Z' })) })).toMatch(/師傅看過，還沒確認$/)
  })

  it('spares the evening-before reminder only when confirmed this week or sent today', () => {
    const confirmedAt = '2026-12-26T00:00:00Z'
    expect(weekPlanCovers({ sentAt: '2026-12-25T10:00:00Z', confirmedAt }, '2026-12-27')).toBe(true)
    expect(weekPlanCovers({ sentAt: '2026-12-25T10:00:00Z', confirmedAt: null }, '2026-12-27')).toBe(false)
    expect(weekPlanCovers({ sentAt: '2026-12-27T10:00:00Z', confirmedAt: null }, '2026-12-27')).toBe(true)
    expect(weekPlanCovers({ sentAt: '2026-12-10T10:00:00Z', confirmedAt }, '2026-12-27')).toBe(false)
    expect(weekPlanCovers({ sentAt: null, confirmedAt }, '2026-12-27')).toBe(false)
  })
})
