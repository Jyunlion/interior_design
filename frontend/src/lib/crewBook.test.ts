import { describe, expect, it } from 'vitest'
import type { CrewBookEntry, CrewBookVisit, CrewContact, CrewContactAssignment } from '../api/types.ts'
import { crewListings, crewSections, crewWhereabouts, stripMondays, stripSpans, tradeChoices, workAhead } from './crewBook.ts'

const today = '2026-12-25'

function visit(startsOn: string, endsOn: string, caseName = '王宅', confirmed = true): CrewBookVisit {
  return { id: 1, caseId: 1, caseName, trade: '水電', startsOn, endsOn, confirmed }
}

function contact(id: number, name: string, trades: string[], lastWorkedOn = ''): CrewContact {
  return { id, name, trades, phone: '', lineId: '', note: '', aliases: [], lastWorkedOn, caseCount: 0 }
}

const names = (sections: ReturnType<typeof crewSections>) => sections.map(({ title, crews }) => [title, ...crews.map((crew) => crew.contact.name)])

describe('crewWhereabouts', () => {
  it('says where the crew is now, goes next, or was last', () => {
    expect(crewWhereabouts([visit('2026-12-24', '2026-12-28')], today)).toBe('在 王宅，到 12/28（一）')
    expect(crewWhereabouts([visit('2026-12-24', today)], today)).toBe('今天在 王宅')
    expect(crewWhereabouts([visit(today, '2026-12-26'), visit(today, today, '林宅')], today)).toBe('在 王宅，到 12/26（六），另外 1 處')
    expect(crewWhereabouts([visit('2027-01-07', '2027-01-08')], today)).toBe('1/7（四）進 王宅')
    expect(crewWhereabouts([visit('2027-01-08', '2027-01-08')], today)).toBe('沒排，1/8（五）進 王宅')
    expect(crewWhereabouts([], today, '林宅')).toBe('沒排，上次 林宅')
    expect(crewWhereabouts([], today)).toBe('沒排')
  })
})

describe('the two-week tape', () => {
  it('cuts visits to the fourteen days shown', () => {
    expect(stripSpans([visit('2026-12-20', '2026-12-26'), visit('2027-01-07', '2027-01-20', '林宅', false), visit('2027-01-08', '2027-01-09')], today)).toEqual([
      { from: 0, days: 2, confirmed: true },
      { from: 13, days: 1, confirmed: false },
    ])
    expect(stripMondays(today)).toEqual([
      { at: 3, day: '2026-12-28' },
      { at: 10, day: '2027-01-04' },
    ])
    expect(stripMondays('2026-12-28').map(({ at }) => at)).toEqual([7])
  })
})

describe('crewSections', () => {
  const contacts = [
    contact(1, '阿明', ['水電', '冷氣'], '2026-12-28'),
    contact(2, '老張', ['水電工程'], '2026-12-01'),
    contact(3, '阿土', ['泥作'], '2026-03-01'),
    contact(4, '小林', []),
  ]
  const book: CrewBookEntry[] = [{ contactId: 1, visits: [visit('2026-12-24', '2026-12-28')], unpaid: 100, lastCase: '林宅' }]
  const crews = crewListings(contacts, book)

  it('puts recent crews first and the others under their trade', () => {
    expect(names(crewSections(crews, { trade: '', query: '' }, today))).toEqual([
      ['最近合作', '阿明', '老張'],
      ['泥作', '阿土'],
      ['未分類', '小林'],
    ])
  })

  it('lists one trade with whoever is free soonest first, however the trade is written', () => {
    expect(tradeChoices(contacts).map(({ label, count }) => [label, count])).toEqual([
      ['水電', 2],
      ['冷氣', 1],
      ['泥作', 1],
      ['未分類', 1],
    ])
    expect(names(crewSections(crews, { trade: '水電', query: '' }, today))).toEqual([['水電', '老張', '阿明']])
    expect(names(crewSections(crews, { trade: '', query: '小林' }, today))).toEqual([['找到的師傅', '小林']])
    expect(crewSections(crews, { trade: '泥作', query: '小林' }, today)).toEqual([])
    const booked = (contactId: number, startsOn: string): CrewBookEntry => ({ contactId, visits: [visit(startsOn, startsOn)], unpaid: 0, lastCase: '' })
    const free = crewListings([1, 2, 3].map((id) => contact(id, `師傅${id}`, ['油漆'], '')), [booked(1, '2027-01-14'), booked(2, '2027-02-11')])
    expect(names(crewSections(free, { trade: '油漆', query: '' }, today))).toEqual([['油漆', '師傅3', '師傅2', '師傅1']])
  })

  it('keeps six recent crews and leaves the rest under their trade', () => {
    const many = crewListings(Array.from({ length: 8 }, (_, i) => contact(i + 1, `師傅${i + 1}`, ['木作'], `2026-12-${String(20 - i).padStart(2, '0')}`)), [])
    expect(names(crewSections(many, { trade: '', query: '' }, today))).toEqual([
      ['最近合作', '師傅1', '師傅2', '師傅3', '師傅4', '師傅5', '師傅6'],
      ['木作', '師傅7', '師傅8'],
    ])
    expect(crewSections(many, { trade: '', query: '' }, today).some(({ folded }) => folded)).toBe(false)
  })

  it('folds the trades of a long book, whoever is free first, but never the recent crews or what was searched', () => {
    const book: CrewBookEntry[] = [{ contactId: 8, visits: [visit(today, '2026-12-28')], unpaid: 0, lastCase: '' }]
    const long = crewListings(Array.from({ length: 11 }, (_, i) => contact(i + 1, `師傅${i + 1}`, ['木作'], `2026-12-${String(20 - i).padStart(2, '0')}`)), book)
    const sections = crewSections(long, { trade: '', query: '' }, today)
    expect(sections.map(({ title, folded = false }) => [title, folded])).toEqual([['最近合作', false], ['木作', true]])
    expect(crewSections(long, { trade: '木作', query: '' }, today).every(({ folded }) => !folded)).toBe(true)
    expect(crewSections(long, { trade: '', query: '師傅1' }, today).every(({ folded }) => !folded)).toBe(true)
  })
})

describe('workAhead', () => {
  it('keeps unfinished visits of open cases in date order', () => {
    const work = (id: number, startsOn: string, endsOn: string, more: Partial<CrewContactAssignment> = {}): CrewContactAssignment => ({ ...visit(startsOn, endsOn), id, doneAt: null, archived: false, ...more })
    const ahead = workAhead(
      [work(1, '2027-01-05', '2027-01-06'), work(2, '2026-12-24', today), work(3, '2027-01-02', '2027-01-03', { archived: true }), work(4, '2026-12-24', today, { doneAt: '2026-12-24T09:00:00Z' }), work(5, '2026-12-01', '2026-12-02')],
      today,
    )
    expect(ahead.map(({ id }) => id)).toEqual([2, 1])
  })
})
