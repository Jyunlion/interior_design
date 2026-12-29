import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewAssignment } from '../api/types.ts'
import { addCrewReport } from './crewReportLine.ts'
import { addTradeLine, appendLines, crewPrefillLines, crewLabel, crewMessage, crewReportsOn, nextTradeMessage, rescheduleReply, workCalendarLines } from './schedule.ts'
import { addDays, formatDayRange } from './dateText.ts'
import { crewsOnDay, doneOnDay, scheduledCrewsOnDay, offCasesOnDay } from './crewsOnDay.ts'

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

afterEach(() => {
  vi.useRealTimers()
})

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
    expect(crewMessage(assignment, 'https://example.test/s/abc')).toContain('備註：管線重拉\n詳情和確認進場：https://example.test/s/abc\n有問題')
  })

  it('does not repeat 工程 when the trade already ends with it', () => {
    expect(crewMessage({ ...assignment, trade: '水電工程' })).toContain('「王宅」水電工程，麻煩')
  })

  it('mentions the client selections before the link', () => {
    const link = 'https://example.test/s/abc'
    const text = (confirmed: number, waiting: number) => crewMessage(assignment, link, [], false, { confirmed, waiting })
    expect(crewMessage(assignment, 'https://example.test/s/abc', [], false, { confirmed: 1, waiting: 1, unsigned: 2 })).toContain('請先對照；另有 1 項還在等業主確認，2 項款式定了、價錢還沒簽，先不要施作。')
    expect(crewMessage(assignment, 'https://example.test/s/abc', [], false, { confirmed: 0, waiting: 0, unsigned: 1 })).toContain('有 1 項材料款式定了、價錢還沒簽，先不要施作（連結裡有列）。')
    expect(text(2, 0)).toContain('備註：管線重拉\n業主選定的材料也在連結裡，施作前請先對照。\n詳情和確認進場：')
    expect(text(2, 1)).toContain('施作前請先對照；另有 1 項還在等業主確認，先不要施作。\n')
    expect(text(0, 1)).toContain('有 1 項材料還在等業主確認，先不要施作（連結裡有列）。\n')
    expect(text(0, 0)).toBe(crewMessage(assignment, link))
    expect(crewMessage(assignment, undefined, [], false, { confirmed: 2, waiting: 0 })).toBe(crewMessage(assignment))
  })

  it('names the drawings tagged for the crew trade above the link', () => {
    expect(crewMessage(assignment, 'https://example.test/s/abc', [], false, undefined, { drawings: ['水電配置圖'] })).toContain(`施工圖請先看：水電配置圖\n施工圖和確認進場：https://example.test/s/abc`)
    expect(crewMessage(assignment, undefined, [], false, undefined, { drawings: ['水電配置圖'] })).toBe(crewMessage(assignment))
    expect(crewMessage(assignment, 'L', [], false, undefined, { drawings: [], hasDrawings: true })).toContain('\n施工圖和確認進場：L')
    expect(crewMessage(assignment, 'L', [], false, undefined, { drawings: [], hasDrawings: false })).not.toContain('圖')
  })

  it('adds the agreed pay line only when asked and the schedule has one', () => {
    const paid = { ...assignment, agreedPay: 65000 }
    expect(crewMessage(paid, 'https://example.test/s/abc', [], true)).toContain('備註：管線重拉\n工錢：NT$ 65,000，沒問題請在連結按「工錢我同意」\n詳情和確認進場：https://example.test/s/abc')
    expect(crewMessage({ ...paid, payAck: { at: '2026-12-15T02:00:00Z', by: '阿明', amount: 65000 } }, 'https://example.test/s/abc', [], true)).toContain('工錢：NT$ 65,000（已講好）\n')
    expect(crewMessage(paid, 'https://example.test/s/abc')).not.toContain('工錢')
    expect(crewMessage({ ...assignment, agreedPay: null }, undefined, [], true)).not.toContain('工錢')
    expect(crewMessage({ ...assignment, agreedPay: null, dayRate: 2500 }, undefined, [], true)).toContain('工錢：點工每工 NT$ 2,500（已講好）')
  })

  it('adds the case work hours and the upcoming off days in the schedule after the address', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-12T02:00:00Z'))
    const offDays = [
      { date: '2026-12-11', reason: '週五' },
      { date: '2026-12-13', reason: '週日' },
    ]
    expect(crewMessage({ ...assignment, workHours: '平日 08:30–17:30', offDays })).toBe(
      '阿明師傅您好，「王宅」水電工程，麻煩 12/11（五）～12/13（日） 進場。\n地址：台北市信義區松仁路 100 號\n可施工時間：平日 08:30–17:30\n這段期間不能施工：12/13（日）\n備註：管線重拉\n有問題再跟我說，謝謝！',
    )
    expect(workCalendarLines({ workHours: '', offDays: [{ date: '2026-12-25', reason: '行憲紀念日' }] }, '2026-12-12')).toEqual(['這段期間不能施工：12/25（五）行憲紀念日'])
    expect(workCalendarLines({ workHours: '', offDays: [] }, '2026-12-12')).toEqual([])
    expect(workCalendarLines({}, '2026-12-12')).toEqual([])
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
    expect(addCrewReport('', { ...done, doneNote: '管線換好了，另外工錢 6000 元' })).toBe('水電：管線換好了')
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
      '阿明師傅您好，王宅的水電已完工（12/10），您的木作可以照 12/12 進場，詳情請看連結：https://example.test/s/abc',
    )
    expect(nextTradeMessage('王宅', { ...notice, crewName: '', startsOn: '2027-01-05' }, 'L')).toBe(
      '師傅您好，王宅的水電已完工（12/10），您的木作可以照 1/5 進場，詳情請看連結：L',
    )
    expect(nextTradeMessage('王宅', notice, 'L', [], { hasDrawings: true })).toContain('進場，詳情與施工圖請看連結：L')
    expect(nextTradeMessage('王宅', { ...notice, crewName: '大同工程行' }, 'L').startsWith('大同工程行您好，')).toBe(true)
  })

  it('tells the covering crew to wait instead of come in while photos are missing', () => {
    const holds = [{ trade: '防水', names: ['防水層與轉角', '試水水位'] }]
    const wait = '先別蓋上去，等我通知。防水還沒拍照：防水層與轉角、試水水位'
    expect(nextTradeMessage('王宅', { ...notice, doneTrade: '防水', trade: '磁磚' }, 'L', holds)).toBe(
      `阿明師傅您好，王宅的防水已完工（12/10），您的磁磚排在 12/12 進場。\n${wait}\n詳情請看連結：L`,
    )
    expect(crewMessage({ ...assignment, coverHolds: holds }, 'L')).toContain(`\n${wait}\n`)
    expect(rescheduleReply({ ...assignment, coverHolds: holds }, true, 'L')).toContain(`\n${wait}\n`)
    expect(crewMessage(assignment, 'L')).not.toContain('先別蓋')
    expect(rescheduleReply(assignment, true, 'L')).not.toContain('先別蓋')
  })

  it('says in one line how many things must be photographed before they are covered', () => {
    const photoItems = [
      { id: 1, name: '給水管走向', waived: false, photoIds: [] },
      { id: 2, name: '試壓表', waived: false, photoIds: [] },
      { id: 3, name: '弱電箱', waived: true, photoIds: [] },
    ]
    expect(crewMessage({ ...assignment, photoItems }, 'L')).toContain('\n有 2 項要先拍照才能封起來，清單在連結裡。\n')
    expect(crewMessage({ ...assignment, photoItems })).not.toContain('拍照')
    expect(crewMessage({ ...assignment, photoItems: [] }, 'L')).not.toContain('拍照')
  })

  it('says how many standards are in the link only when there is a link and at least one', () => {
    const standards = ['磁磚留縫 2 mm', '先排磚']
    expect(crewMessage({ ...assignment, standards }, 'L')).toContain('\n施工要求 2 條在連結裡。\n')
    expect(crewMessage({ ...assignment, standards })).not.toContain('施工要求')
    expect(crewMessage({ ...assignment, standards: [] }, 'L')).not.toContain('施工要求')
    expect(crewMessage(assignment, 'L')).not.toContain('施工要求')
  })

  it('stops listing a crew after the completion day and skips the case off days inside the schedule', () => {
    const offDays = [
      { date: '2026-12-25', reason: '行憲紀念日' },
      { date: '2026-12-27', reason: '週日' },
    ]
    const ming = { ...assignment, id: 7, startsOn: '2026-12-21', endsOn: '2026-12-28', offDays }
    const listed = (crew: CrewAssignment) => ['2026-12-20', '2026-12-21', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29'].filter((day) => scheduledCrewsOnDay([crew], day).length > 0)
    expect(listed(ming)).toEqual(['2026-12-21', '2026-12-26', '2026-12-28'])
    expect(listed({ ...ming, offDays: [] })).toEqual(['2026-12-21', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'])
    const done = { ...ming, doneAt: '2026-12-23T02:00:00Z' }
    expect(['2026-12-22', '2026-12-23', '2026-12-24'].filter((day) => scheduledCrewsOnDay([done], day).length > 0)).toEqual(['2026-12-22', '2026-12-23'])
    expect(doneOnDay(done, '2026-12-23')).toBe(true)
    expect(doneOnDay(done, '2026-12-22')).toBe(false)
    expect(doneOnDay(ming, '2026-12-23')).toBe(false)
    expect(scheduledCrewsOnDay([{ ...ming, doneAt: '2026-12-27T03:00:00Z' }], '2026-12-27')).toHaveLength(1)
    expect(scheduledCrewsOnDay([{ ...ming, startsOn: '2026-12-27' }], '2026-12-27')).toEqual([])
    expect(scheduledCrewsOnDay([{ ...ming, doneAt: '2026-12-19T03:00:00Z' }], '2026-12-21')).toEqual([])
  })

  it('names each case that cannot work on a day once, skipping finished crews', () => {
    const offDays = [{ date: '2026-12-25', reason: '行憲紀念日' }]
    const wang = { ...assignment, id: 7, startsOn: '2026-12-21', endsOn: '2026-12-28', offDays }
    const wangPaint = { ...wang, id: 8, trade: '油漆' }
    const lin = { ...wang, id: 9, caseId: 2, caseName: '林宅', offDays: [{ date: '2026-12-25', reason: '不施工日' }] }
    const open = { ...wang, id: 10, caseId: 3, caseName: '陳宅', offDays: [] }
    const finished = { ...wang, id: 11, caseId: 4, caseName: '張宅', doneAt: '2026-12-22T02:00:00Z' }
    expect(offCasesOnDay([wang, wangPaint, lin, open, finished], '2026-12-25')).toBe('王宅（行憲紀念日）、林宅（不施工日）')
    expect(offCasesOnDay([wang], '2026-12-24')).toBe('')
  })
})

describe('crew prefill for site logs', () => {
  const labor = { workOn: '2026-12-12', workers: 2, note: '', reportedBy: '', reportedAt: '', correctedAt: null }

  it('lists crews on the day with reported headcount', () => {
    const wood = { ...assignment, id: 2, trade: '木作', crewName: '阿木', laborDays: [labor] }
    expect(crewPrefillLines([assignment, wood], '2026-12-12')).toEqual(['水電（阿明）', '木作（阿木）2 人'])
  })

  it('skips crews finished earlier, off days and other dates', () => {
    const finished = { ...assignment, id: 2, trade: '泥作', doneAt: '2026-12-11T09:00:00Z' }
    const off = { ...assignment, id: 3, trade: '油漆', offDays: [{ date: '2026-12-12', reason: '颱風' }] }
    expect(crewPrefillLines([finished, off], '2026-12-12')).toEqual([])
    expect(crewPrefillLines([assignment], '2026-12-20')).toEqual([])
  })

  it('appends lines once and keeps what was typed', () => {
    expect(appendLines('今天順利', ['水電（阿明）'])).toBe('今天順利\n水電（阿明）')
    expect(appendLines('水電（阿明）', ['水電（阿明）', '木作 2 人'])).toBe('水電（阿明）\n木作 2 人')
    expect(appendLines('', ['水電（阿明）'])).toBe('水電（阿明）')
    expect(appendLines('水電（阿明）', ['水電（阿明）'])).toBe('水電（阿明）')
  })
})
