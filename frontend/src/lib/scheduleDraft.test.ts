import { describe, expect, it } from 'vitest'
import type { DraftTrade } from '../api/types.ts'
import { draftPlan, type DraftRow, draftRows, draftVisits, finishFit, firstDraftDay, moveRow } from './scheduleDraft.ts'

const calendar = { offWeekdays: [0], offDates: [{ date: '2026-12-25', reason: '行憲紀念日' }] }
const ming = { name: '阿明', phone: '0912345678', cases: 3 }
const trade = (name: string, days: number, crews: DraftTrade['crews'] = []): DraftTrade => ({ trade: name, days, pastWorks: 0, crews })
const trades = [trade('拆除', 2), trade('水電', 3, [ming, { name: '阿電', phone: '', cases: 1 }]), trade('木作', 4, [{ name: '阿木', phone: '', cases: 0 }, { name: '阿林', phone: '', cases: 0 }])]
const with_ = (patch: Record<string, Partial<DraftRow>>) => draftRows(trades).map((row) => ({ ...row, ...patch[row.trade] }))
const datesOf = (rows: DraftRow[]) => draftPlan(rows, '2026-12-23', calendar).rows.map((row) => `${row.trade} ${row.startsOn}～${row.endsOn}`)

describe('draftPlan', () => {
  it('puts the trades one after another on the days the site works', () => {
    expect(datesOf(draftRows(trades))).toEqual(['拆除 2026-12-23～2026-12-24', '水電 2026-12-26～2026-12-29', '木作 2026-12-30～2027-01-02'])
    expect(draftPlan(draftRows(trades), '2026-12-27', calendar)).toMatchObject({ endsOn: '2027-01-06', workDays: 9, rows: [{ startsOn: '2026-12-28' }, {}, {}] })
  })

  it('lets a trade begin before the ones above are done, never before the first day', () => {
    expect(datesOf(with_({ 水電: { overlap: 1 } }))).toEqual(['拆除 2026-12-23～2026-12-24', '水電 2026-12-24～2026-12-28', '木作 2026-12-29～2027-01-01'])
    expect(datesOf(with_({ 水電: { overlap: 9 } }))[1]).toBe('水電 2026-12-23～2026-12-26')
    expect(datesOf(with_({ 水電: { overlap: 3, days: 1 } }))[2]).toBe('木作 2026-12-26～2026-12-30')
  })

  it('closes the gap when a trade is left out, and swaps with the next one shown', () => {
    const rows = with_({ 水電: { left: true } })
    expect(datesOf(rows)).toEqual(['拆除 2026-12-23～2026-12-24', '木作 2026-12-26～2026-12-30'])
    expect(moveRow(rows, '拆除', 1).map((row) => row.trade)).toEqual(['木作', '水電', '拆除'])
    expect(moveRow(rows, '拆除', -1)).toBe(rows)
    expect(draftPlan([], '2026-12-23', calendar)).toEqual({ rows: [], endsOn: '', workDays: 0 })
  })
})

describe('what the draft starts from', () => {
  it('picks who usually does the trade, or nobody when unsure', () => {
    expect(draftRows(trades).map(({ crewName }) => crewName)).toEqual(['', '阿明', ''])
    expect(draftRows([trade('油漆', 1, [{ name: '阿漆', phone: '', cases: 0 }])])[0].crewName).toBe('阿漆')
  })

  it('begins after today, after the agreed start and after what is booked already', () => {
    expect(firstDraftDay(calendar, '2026-12-24', '', [])).toBe('2026-12-26')
    expect(firstDraftDay(calendar, '2026-12-24', '2027-01-05', [])).toBe('2027-01-05')
    expect(firstDraftDay(calendar, '2026-12-24', '2027-01-05', [{ endsOn: '2027-01-09' }])).toBe('2027-01-11')
  })

  it('says whether the case can finish on time', () => {
    expect(finishFit('2027-01-06', '2027-01-08', calendar)).toEqual({ late: false, text: '來得及，預計完工 1/8（五）' })
    expect(finishFit('2027-01-12', '2027-01-08', calendar)).toEqual({ late: true, text: '比預計完工 1/8（五）晚 3 個工作天' })
    expect(finishFit('2027-01-12', '', calendar)).toBeNull()
  })

  it('gives each visit the photos and standards the single form would, once per case', () => {
    const { rows } = draftPlan(draftRows(trades), '2026-12-23', calendar)
    const visits = draftVisits(rows, {
      photoLists: [{ trade: '水電', names: ['配管', '全景'] }, { trade: '木作', names: ['角料', '全景'] }] as never,
      workStandards: [{ trade: '木作', lines: ['先彈線'] }] as never,
      listedElsewhere: ['角料'],
    })
    expect(visits.map(({ crewName, crewPhone, photoList, standards }) => [crewName, crewPhone, photoList, standards])).toEqual([
      ['', '', undefined, undefined],
      ['阿明', '0912345678', ['配管', '全景'], undefined],
      ['', '', undefined, ['先彈線']],
    ])
  })
})
