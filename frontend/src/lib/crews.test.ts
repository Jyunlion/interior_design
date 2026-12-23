import { describe, expect, it } from 'vitest'
import type { Crew, CrewAssignment, CrewAssignmentInput, CrewContact } from '../api/types.ts'
import {
  assignmentState,
  bookingConflicts,
  bookingRange,
  conflictNotice,
  contactForPayee,
  contactFromAssignment,
  contactPatch,
  contactsByTrade,
  importNotice,
  parseAliases,
  crewAutofill,
  crewOptions,
  crewStatementMessage,
  directoryCrews,
  findCrew,
  knownTrades,
  matchesContact,
  mergeCrews,
  missingFromDirectory,
  parseTrades,
  payeeContactMatch,
  payeeOptions,
  payeeTrade,
  pastDay,
  pastDayRange,
  rescheduleConflictNotice,
  telHref,
  unlistedCrews,
} from './crews.ts'

const crews: Crew[] = [
  { name: '阿明', trade: '水電', phone: '0912-345-678', lastSeen: '2026-12-11' },
  { name: '陳師傅', trade: '泥作', phone: '', lastSeen: '2026-12-01' },
  { name: '阿明', trade: '冷氣', phone: '0912-000-111', lastSeen: '2026-10-01' },
]

const blank: CrewAssignmentInput = { trade: '', crewName: '', crewPhone: '', startsOn: '2026-12-20', endsOn: '', note: '', agreedPay: null, sundayWork: false }

describe('crews', () => {
  it('prefers the crew of the typed trade', () => {
    expect(findCrew(crews, ' 阿明 ', '冷氣')?.phone).toBe('0912-000-111')
    expect(findCrew(crews, '阿明', '')?.trade).toBe('水電')
    expect(findCrew(crews, '小王', '')).toBeUndefined()
    expect(findCrew(crews, '', '')).toBeUndefined()
    expect(findCrew(crews, '阿明', '冷氣工程')?.phone).toBe('0912-000-111')
  })

  it('fills only empty trade and phone', () => {
    expect(crewAutofill(crews, blank, '阿明')).toEqual({ crewName: '阿明', trade: '水電', crewPhone: '0912-345-678' })
    expect(crewAutofill(crews, { ...blank, trade: '冷氣', crewPhone: '02-1234' }, '阿明')).toEqual({ crewName: '阿明' })
    expect(crewAutofill(crews, blank, '陳師傅')).toEqual({ crewName: '陳師傅', trade: '泥作' })
    expect(crewAutofill(crews, blank, '阿')).toEqual({ crewName: '阿' })
  })

  it('lists crews of the typed trade first', () => {
    expect(crewOptions(crews, '泥作').map((crew) => crew.name)).toEqual(['陳師傅', '阿明', '阿明'])
    expect(crewOptions(crews, '泥水師傅').map((crew) => crew.name)).toEqual(['陳師傅', '阿明', '阿明'])
    expect(knownTrades(crews)).toEqual(['水電', '泥作', '冷氣'])
  })

  const base = { trade: '水電', crewPhone: '', note: '', caseId: 2, caseAddress: '', siteRules: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, agreedPay: null, sundayWork: false, claimedPay: 0 }

  it('finds the same crew booked on overlapping days', () => {
    const booked: CrewAssignment[] = [
      { ...base, id: 1, caseName: '林辦公室', crewName: '阿明', startsOn: '2026-12-11', endsOn: '2026-12-13' },
      { ...base, id: 2, caseName: '王宅', crewName: '阿明', startsOn: '2026-12-14', endsOn: '2026-12-14' },
      { ...base, id: 3, caseName: '林辦公室', crewName: '陳師傅', startsOn: '2026-12-12', endsOn: '2026-12-12' },
    ]
    expect(bookingConflicts(booked, { crewName: ' 阿明', startsOn: '2026-12-13', endsOn: '' }).map((a) => a.id)).toEqual([1])
    expect(bookingConflicts(booked, { crewName: '阿明', startsOn: '2026-12-12', endsOn: '2026-12-20' }, undefined, 2).map((a) => a.id)).toEqual([1])
    expect(bookingConflicts(booked, { crewName: '', startsOn: '2026-12-12', endsOn: '' })).toEqual([])
    expect(bookingRange({ crewName: '阿明', startsOn: '2026-12-12', endsOn: '2026-12-01' })).toEqual({ from: '2026-12-12', to: '2026-12-12' })
    expect(conflictNotice('阿明', [booked[0]])).toBe('阿明這段時間也排在：林辦公室 12/11（五）～12/13（日）。確定師傅排得過來再送出。')
    expect(rescheduleConflictNotice(' 阿明', [booked[0], booked[1]])).toBe('撞期：阿明新日期也排在 林辦公室 12/11（五）～12/13（日）、王宅 12/14（一）。先跟師傅確認排得過來再採用。')
  })

  it('counts a clash only on a day both cases really work', () => {
    const calendar = { offWeekdays: [0], offDates: [{ date: '2026-12-15', reason: '不施工日' }] }
    const overlapping = (offDays: CrewAssignment['offDays'], own: { startsOn: string; endsOn: string; sundayWork?: boolean }) =>
      bookingConflicts([{ ...base, id: 1, caseName: '林辦公室', crewName: '阿明', startsOn: '2026-12-13', endsOn: '2026-12-15', offDays }], { crewName: '阿明', ...own }, calendar).length
    const theirSunday = [{ date: '2026-12-13', reason: '週日' }]
    expect(overlapping(theirSunday, { startsOn: '2026-12-12', endsOn: '2026-12-13', sundayWork: true })).toBe(0)
    expect(overlapping([], { startsOn: '2026-12-12', endsOn: '2026-12-13' })).toBe(0)
    expect(overlapping([], { startsOn: '2026-12-12', endsOn: '2026-12-13', sundayWork: true })).toBe(1)
    expect(overlapping(theirSunday, { startsOn: '2026-12-15', endsOn: '2026-12-18' })).toBe(0)
    expect(overlapping(theirSunday, { startsOn: '2026-12-14', endsOn: '2026-12-18' })).toBe(1)
  })

  describe('directory', () => {
    const contact = (id: number, name: string, trades: string[], phone = '', lastWorkedOn = ''): CrewContact => ({ id, name, trades, phone, lineId: '', note: '', aliases: [], lastWorkedOn, caseCount: 0 })
    const ming = contact(1, '阿明', ['水電', '冷氣'], '0912-345-678', '2026-12-11')
    const chen = contact(2, '陳師傅', ['泥作'])
    const lin = contact(3, '小林', [])

    it('parses trades typed with any separator', () => {
      expect(parseTrades(' 水電、冷氣,木作，水電 / 油漆 ')).toEqual(['水電', '冷氣', '木作', '油漆'])
      expect(parseTrades('  ')).toEqual([])
      expect(telHref('0912-345 678')).toBe('tel:0912345678')
    })

    it('groups contacts by trade with untagged ones last', () => {
      expect(contactsByTrade([lin, ming, chen]).map((group) => [group.trade, group.contacts.map((c) => c.name)])).toEqual([
        ['水電', ['阿明']],
        ['冷氣', ['阿明']],
        ['泥作', ['陳師傅']],
        ['未分類', ['小林']],
      ])
    })

    it('searches name, trade and phone digits', () => {
      expect(matchesContact(ming, '冷')).toBe(true)
      expect(matchesContact(ming, '345678')).toBe(true)
      expect(matchesContact(ming, '09')).toBe(false)
      expect(matchesContact(chen, '')).toBe(true)
    })

    it('lists directory crews before past ones and drops duplicates', () => {
      const merged = mergeCrews(directoryCrews([ming, lin]), crews)
      expect(merged.map((crew) => `${crew.name}/${crew.trade}`)).toEqual(['阿明/水電', '阿明/冷氣', '小林/', '陳師傅/泥作'])
    })

    it('fills the picked trade, name and phone', () => {
      expect(contactPatch(blank, ming, '冷氣')).toEqual({ crewName: '阿明', crewPhone: '0912-345-678', trade: '冷氣' })
      expect(contactPatch({ ...blank, trade: '拆除', crewPhone: '02' }, lin, '未分類')).toEqual({ crewName: '小林', crewPhone: '' })
      expect(contactPatch(blank, chen, '')).toEqual({ crewName: '陳師傅', crewPhone: '', trade: '泥作' })
    })

    it('labels past work', () => {
      expect(pastDay('2026-03-02', '2026-12-11')).toBe('3/2（一）')
      expect(pastDay('2025-03-02', '2026-12-11')).toBe('2025/3/2')
      expect(pastDayRange('2025-12-30', '2026-01-02', '2026-12-11')).toBe('2025/12/30～1/2（五）')
      const work = { id: 1, caseId: 1, caseName: '王宅', trade: '水電', startsOn: '2026-12-01', endsOn: '2026-12-03', doneAt: null }
      expect(assignmentState(work, '2026-12-03')).toBe('scheduled')
      expect(assignmentState(work, '2026-12-04')).toBe('unreported')
      expect(assignmentState({ ...work, doneAt: '2026-12-03T10:00:00Z' }, '2026-12-04')).toBe('done')
    })
  })
})

describe('crew directory links', () => {
  const directory: CrewContact[] = [
    { id: 3, name: '小林', trades: ['木作', '油漆'], phone: '0933-111-222', lineId: '', note: '', aliases: ['木作小林'], lastWorkedOn: '', caseCount: 0 },
    { id: 4, name: '冠軍建材', trades: [], phone: '', lineId: '', note: '', aliases: [], lastWorkedOn: '', caseCount: 0 },
  ]

  it('offers to add a crew whose name and phone are not in the directory', () => {
    expect(missingFromDirectory(directory, { crewName: ' 阿明 ', crewPhone: '0912-345-678' })).toBe(true)
    expect(missingFromDirectory(directory, { crewName: '小林', crewPhone: '' })).toBe(false)
    expect(missingFromDirectory(directory, { crewName: '林師傅', crewPhone: '0933111222' })).toBe(false)
    expect(missingFromDirectory(directory, { crewName: '', crewPhone: '0912-000-000' })).toBe(false)
    expect(missingFromDirectory([], { crewName: '阿明', crewPhone: '' })).toBe(true)
    expect(missingFromDirectory(directory, { crewName: '木作小林', crewPhone: '' })).toBe(false)
  })

  it('lists each unlisted scheduled crew once, merging trades and phone, minus dismissed names', () => {
    const scheduled = [
      { crewName: '阿忠', crewPhone: '', trade: '水電' },
      { crewName: ' 阿忠 ', crewPhone: '0912-345-678', trade: '冷氣' },
      { crewName: '阿忠', crewPhone: '0900-000-000', trade: '水電' },
      { crewName: '木作小林', crewPhone: '', trade: '木作' },
      { crewName: '', crewPhone: '', trade: '油漆' },
      { crewName: '大同建材', crewPhone: '', trade: '玻璃' },
    ]
    expect(unlistedCrews(scheduled, directory, ['大同建材'])).toEqual([
      { name: '阿忠', trades: ['水電', '冷氣'], phone: '0912-345-678', lineId: '', note: '', aliases: [] },
    ])
  })

  it('finds the contact for a payee by exact name or alias', () => {
    expect(contactForPayee(directory, ' 木作小林 ')?.id).toBe(3)
    expect(contactForPayee(directory, '小林')?.id).toBe(3)
    expect(contactForPayee(directory, '林')).toBeUndefined()
    expect(contactForPayee(directory, ' ')).toBeUndefined()
    expect(payeeTrade(directory, '木作小林', '')).toBe('木作')
    expect(matchesContact(directory[0], '木作小')).toBe(true)
  })

  it('parses aliases without splitting on spaces', () => {
    expect(parseAliases('水電阿明、 水電  阿明 ,明哥，明哥\n')).toEqual(['水電阿明', '水電 阿明', '明哥'])
    expect(parseAliases('')).toEqual([])
  })

  it('words the import result', () => {
    expect(importNotice(2, 3)).toBe('已從排程匯入 2 位師傅')
    expect(importNotice(0, 1)).toContain('排程裡沒有新的師傅')
    expect(importNotice(0, 0)).toBe('排程和支出裡的付款對象都已經在通訊錄了')
  })

  it('builds a contact from the assignment', () => {
    expect(contactFromAssignment({ crewName: ' 阿明 ', crewPhone: '0912-345-678 ', trade: ' 水電 ' })).toEqual({
      name: '阿明',
      trades: ['水電'],
      phone: '0912-345-678',
      lineId: '',
      note: '',
      aliases: [],
    })
    expect(contactFromAssignment({ crewName: '阿明', crewPhone: '', trade: '' }).trades).toEqual([])
  })

  it('lists directory crews first with their trades, then past payees', () => {
    expect(payeeOptions(directory, ['阿明', '小林'])).toEqual([
      { value: '小林', label: '師傅通訊錄・木作、油漆' },
      { value: '冠軍建材', label: '師傅通訊錄' },
      { value: '木作小林', label: '小林的別名' },
      { value: '阿明', label: '' },
    ])
  })

  it('suggests the one contact whose name or alias overlaps the typed payee', () => {
    const contacts: CrewContact[] = [...directory, { id: 5, name: '阿明', trades: ['水電'], phone: '', lineId: '', note: '', aliases: [], lastWorkedOn: '', caseCount: 0 }]
    expect(payeeContactMatch(contacts, ' 水電阿明 ')).toEqual({ contact: contacts[2], payee: '水電阿明' })
    expect(payeeContactMatch(contacts, '冠軍')?.contact.name).toBe('冠軍建材')
    expect(payeeContactMatch(contacts, '木作小林師傅')?.contact.name).toBe('小林')
    expect(payeeContactMatch(contacts, '阿明')).toBeUndefined()
    expect(payeeContactMatch(contacts, '木作小林')).toBeUndefined()
    expect(payeeContactMatch(contacts, '明')).toBeUndefined()
    expect(payeeContactMatch(contacts, '大同油漆')).toBeUndefined()
    expect(payeeContactMatch([...contacts, { ...contacts[2], id: 6, name: '水電阿明哥' }], '水電阿明')).toBeUndefined()
  })

  it('fills the expense trade from the directory only when it is empty', () => {
    expect(payeeTrade(directory, '小林', '')).toBe('木作')
    expect(payeeTrade(directory, '小林', '油漆')).toBeUndefined()
    expect(payeeTrade(directory, '小', '')).toBeUndefined()
    expect(payeeTrade(directory, '冠軍建材', '')).toBeUndefined()
  })
})

describe('crewStatementMessage', () => {
  it('greets the crew and puts the link on its own line', () => {
    expect(crewStatementMessage('阿明', 'https://example.test/s/abc')).toBe(
      '阿明師傅您好，這是您的對帳單，列出各案應付、已付金額和付款日，之後付款會自動更新，隨時點開就能看：\nhttps://example.test/s/abc\n有對不上的地方再跟我說，謝謝！',
    )
    expect(crewStatementMessage('冠軍建材行', 'L').startsWith('冠軍建材行您好，')).toBe(true)
  })
})
