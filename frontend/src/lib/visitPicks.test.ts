import { describe, expect, it } from 'vitest'
import type { Crew, CrewBookEntry, CrewContact } from '../api/types.ts'
import { crewPicks, tradePicks } from './visitPicks.ts'
import { visitDetailsSummary } from './visitForm.ts'

const crew = (name: string, trade: string, lastSeen = '', phone = ''): Crew => ({ name, trade, phone, lastSeen })
const contact = (id: number, name: string, phone = '') => ({ id, name, trades: [], phone, lineId: '', note: '', aliases: [], lastWorkedOn: '', caseCount: 0 }) as CrewContact

describe('tradePicks', () => {
  it('puts what the quote still needs first and lists every trade once', () => {
    const picks = tradePicks(['拆除', '水電', '木作工程'], [{ trade: '拆除工程' }], [crew('阿明', '水電工'), crew('小冷', '冷氣')])
    expect(picks.needed).toEqual(['水電', '木作工程'])
    expect(picks.others).toEqual(['拆除工程', '冷氣', '泥作', '油漆', '系統櫃'])
  })

  it('still offers the usual trades to a studio without any record', () => {
    expect(tradePicks([], [], [])).toEqual({ needed: [], others: ['泥作', '油漆', '木作', '水電', '系統櫃'] })
  })
})

describe('crewPicks', () => {
  it('lists the crews of the trade once, the latest first, with their phone and where they are booked', () => {
    const visit = { id: 1, caseId: 2, caseName: '王宅', trade: '水電', startsOn: '2027-01-04', endsOn: '2027-01-06', confirmed: false }
    const book: CrewBookEntry[] = [{ contactId: 5, visits: [visit], unpaid: 0, lastCase: '' }]
    const crews = [crew('阿明', '水電', '2026-10-01', '0911'), crew('阿水', '水電工程', '2026-12-01'), crew('小林', '油漆', '2026-12-20'), crew('阿明', '水電工', '2026-09-01')]
    const picks = crewPicks('水電師傅', crews, [{ ...contact(5, '阿明', '0912'), track: { jobs: 2, kept: 2, asked: 0, reworks: 0, defects: 0, failedRechecks: 0, lastMemo: '會準時', lastMemoCase: '' } }], book)
    expect(picks.map(({ name, phone, inBook, visits }) => [name, phone, inBook, visits.length])).toEqual([
      ['阿水', '', false, 0],
      ['阿明', '0912', true, 1],
    ])
    expect(picks.map(({ memo }) => memo)).toEqual(['', '會準時'])
  })
})

describe('visitDetailsSummary', () => {
  it('says what is set and nothing about the rest', () => {
    const blank = { pay: null, perDay: false, fromLast: false, note: '', standards: 0, photos: 0 }
    expect(visitDetailsSummary(blank)).toBe('還沒填')
    expect(visitDetailsSummary({ ...blank, pay: 65000, fromLast: true, note: '停後巷', standards: 3, photos: 2 }).replace(/[\s\u00a0\u2060]+/g, ' ')).toBe('包工 NT$ 65,000（上次的）・停後巷・要求 3 條・拍照 2 項')
    expect(visitDetailsSummary({ ...blank, pay: 2800, perDay: true })).toContain('點工每工')
  })
})
