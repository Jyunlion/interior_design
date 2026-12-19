import { describe, expect, it } from 'vitest'
import type { CrewAssignment } from '../api/types.ts'
import { addCrewReport, addDays, addTradeLine, crewLabel, crewMessage, crewReportsOn, crewsOnDay, doneOnDay, formatDayRange, nextTradeMessage, rescheduleReply, scheduledCrewsOnDay } from './schedule.ts'

const assignment: CrewAssignment = {
  id: 1,
  caseId: 1,
  caseName: '王宅',
  caseAddress: '台北市信義區松仁路 100 號',
  siteRules: '',
  confirmedAt: null,
  confirmedBy: '',
  doneAt: null,
  doneBy: '',
  doneNote: '',
  unfinished: [],
  reschedule: null,
  agreedPay: null,
  sundayWork: false,
  claimedPay: 0,
  photoIds: [],
  trade: '水電',
  crewName: '阿明',
  crewPhone: '',
  startsOn: '2026-12-11',
  endsOn: '2026-12-13',
  note: '管線重拉',
}

describe('schedule helpers', () => {
  it('formats single days and ranges with weekdays', () => {
    expect(formatDayRange('2026-12-11', '2026-12-11')).toBe('12/11（五）')
    expect(formatDayRange('2026-12-11', '2026-12-13')).toBe('12/11（五）～12/13（日）')
  })

  it('adds days across month ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('writes a LINE message for the crew with date, address and note', () => {
    expect(crewMessage(assignment)).toBe(
      '阿明師傅您好，「王宅」水電工程，麻煩 12/11（五）～12/13（日） 進場。\n地址：台北市信義區松仁路 100 號\n備註：管線重拉\n有問題再跟我說，謝謝！',
    )
    expect(crewMessage({ ...assignment, crewName: '', caseAddress: '', note: '' })).toBe(
      '師傅您好，「王宅」水電工程，麻煩 12/11（五）～12/13（日） 進場。\n有問題再跟我說，謝謝！',
    )
    expect(crewMessage({ ...assignment, siteRules: '平日 9:00–17:00 施工\n管理室 02-2700-1234' })).toBe(
      '阿明師傅您好，「王宅」水電工程，麻煩 12/11（五）～12/13（日） 進場。\n地址：台北市信義區松仁路 100 號\n工地須知：\n平日 9:00–17:00 施工\n管理室 02-2700-1234\n備註：管線重拉\n有問題再跟我說，謝謝！',
    )
    expect(crewMessage(assignment, 'https://example.test/s/abc')).toContain('備註：管線重拉\n施工圖和確認進場：https://example.test/s/abc\n有問題')
  })

  it('adds the agreed pay line only when asked and the schedule has one', () => {
    const paid = { ...assignment, agreedPay: 65000 }
    expect(crewMessage(paid, 'https://example.test/s/abc', [], true)).toContain('備註：管線重拉\n工錢：NT$ 65,000（已講好）\n施工圖和確認進場：https://example.test/s/abc')
    expect(crewMessage(paid, 'https://example.test/s/abc')).not.toContain('工錢')
    expect(crewMessage({ ...assignment, agreedPay: null }, undefined, [], true)).not.toContain('工錢')
    expect(crewMessage({ ...assignment, agreedPay: null, dayRate: 2500 }, undefined, [], true)).toContain('工錢：點工每工 NT$ 2,500（已講好）')
  })

  it('lists the crew work items right after the address', () => {
    const work = [
      { key: 'quote:1:0', name: '浴室給排水管更新', brandModel: '', unit: '式', quantityMilli: 1000, note: '', changeOrderNumber: 0, changeOrderTitle: '', changeOrderReason: '', approvedOn: '' },
      { key: 'quote:1:1', name: '廚房冷熱水出口', brandModel: '', unit: '處', quantityMilli: 4000, note: '', changeOrderNumber: 0, changeOrderTitle: '', changeOrderReason: '', approvedOn: '' },
    ]
    expect(crewMessage(assignment, undefined, work)).toBe(
      '阿明師傅您好，「王宅」水電工程，麻煩 12/11（五）～12/13（日） 進場。\n地址：台北市信義區松仁路 100 號\n施工項目：浴室給排水管更新 1式、廚房冷熱水出口 4處\n備註：管線重拉\n有問題再跟我說，謝謝！',
    )
  })
})

describe('site log crew helpers', () => {
  it('finds crews working on a day, including the last day', () => {
    const other = { ...assignment, id: 2, trade: '泥作', crewName: '', startsOn: '2026-12-14', endsOn: '2026-12-14' }
    expect(crewsOnDay([assignment, other], '2026-12-13').map((a) => a.id)).toEqual([1])
    expect(crewsOnDay([assignment, other], '2026-12-14').map((a) => a.id)).toEqual([2])
    expect(crewsOnDay([assignment, other], '2026-12-10')).toEqual([])
    expect(crewLabel(assignment)).toBe('水電（阿明）')
    expect(crewLabel(other)).toBe('泥作')
  })

  it('adds one line per trade without duplicating', () => {
    expect(addTradeLine('', '水電')).toBe('水電：')
    expect(addTradeLine('今天天氣好\n', '水電')).toBe('今天天氣好\n水電：')
    expect(addTradeLine('水電：完成配管', '水電')).toBe('水電：完成配管')
  })
})

describe('crew done reports in site logs', () => {
  it('finds reports by their Taipei day and adds each note once', () => {
    const done = { ...assignment, doneAt: '2026-12-12T17:30:00Z', doneBy: '阿明', doneNote: '管線已試壓\n明天封板', photoIds: [5, 6] }
    expect(crewReportsOn([assignment, done], '2026-12-13').map((a) => a.id)).toEqual([1])
    expect(crewReportsOn([assignment, done], '2026-12-12')).toEqual([])
    const once = addCrewReport('泥作：貼磚', done)
    expect(once).toBe('泥作：貼磚\n水電：管線已試壓 明天封板')
    expect(addCrewReport(once, done)).toBe(once)
    expect(addCrewReport('', { ...done, doneNote: '' })).toBe('水電：完工')
  })
})

describe('reschedule replies', () => {
  it('tells the crew the new or kept dates with the link', () => {
    expect(rescheduleReply(assignment, true, 'https://x/s/t')).toBe('阿明師傅您好，好，改到 12/11（五）～12/13（日），請再按連結確認：https://x/s/t\n有問題再跟我說，謝謝！')
    expect(rescheduleReply({ ...assignment, crewName: '' }, false, 'https://x/s/t')).toBe(
      '師傅您好，抱歉這次維持原日期 12/11（五）～12/13（日），麻煩照原訂時間進場，請再按連結確認：https://x/s/t\n有問題再跟我說，謝謝！',
    )
  })
})

describe('next trade notice', () => {
  const notice = { assignmentId: 9, trade: '木作', crewName: '阿明', startsOn: '2026-12-12', doneTrade: '水電', doneOn: '2026-12-10' }

  it('tells the next crew the previous trade is done and when to come in', () => {
    expect(nextTradeMessage('王宅', notice, 'https://example.test/s/abc')).toBe(
      '阿明師傅您好，王宅的水電已完工（12/10），您的木作可以照 12/12 進場，詳情與施工圖請看連結：https://example.test/s/abc',
    )
    expect(nextTradeMessage('王宅', { ...notice, crewName: '', startsOn: '2027-01-05' }, 'L')).toBe(
      '師傅您好，王宅的水電已完工（12/10），您的木作可以照 1/5 進場，詳情與施工圖請看連結：L',
    )
    expect(nextTradeMessage('王宅', { ...notice, crewName: '大同工程行' }, 'L').startsWith('大同工程行您好，')).toBe(true)
  })

  it('stops listing a crew after the completion day and skips Sundays inside the schedule', () => {
    const ming = { ...assignment, id: 7, startsOn: '2026-12-21', endsOn: '2026-12-28' }
    const listed = (crew: CrewAssignment) => ['2026-12-20', '2026-12-21', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29'].filter((day) => scheduledCrewsOnDay([crew], day).length > 0)
    expect(listed(ming)).toEqual(['2026-12-21', '2026-12-26', '2026-12-28'])
    const done = { ...ming, doneAt: '2026-12-23T02:00:00Z' }
    expect(['2026-12-22', '2026-12-23', '2026-12-24'].filter((day) => scheduledCrewsOnDay([done], day).length > 0)).toEqual(['2026-12-22', '2026-12-23'])
    expect(doneOnDay(done, '2026-12-23')).toBe(true)
    expect(doneOnDay(done, '2026-12-22')).toBe(false)
    expect(doneOnDay(ming, '2026-12-23')).toBe(false)
    expect(scheduledCrewsOnDay([{ ...ming, doneAt: '2026-12-27T03:00:00Z' }], '2026-12-27')).toHaveLength(1)
    expect(scheduledCrewsOnDay([{ ...ming, startsOn: '2026-12-27' }], '2026-12-27')).toHaveLength(1)
    expect(scheduledCrewsOnDay([{ ...ming, doneAt: '2026-12-19T03:00:00Z' }], '2026-12-21')).toEqual([])
  })

  it('lists every Sunday in the range when the crew also works on Sundays, still stopping after completion', () => {
    const ming = { ...assignment, id: 7, startsOn: '2026-12-21', endsOn: '2027-01-04', sundayWork: true }
    const sundays = ['2026-12-20', '2026-12-27', '2027-01-03', '2027-01-10']
    expect(sundays.filter((day) => scheduledCrewsOnDay([ming], day).length > 0)).toEqual(['2026-12-27', '2027-01-03'])
    const done = { ...ming, doneAt: '2026-12-29T02:00:00Z' }
    expect(sundays.filter((day) => scheduledCrewsOnDay([done], day).length > 0)).toEqual(['2026-12-27'])
  })
})
