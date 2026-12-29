import { describe, expect, it } from 'vitest'
import type { Cabinet } from '../api/types.ts'
import { blankAnswer } from './firstMeeting.ts'
import { groupsFor, isAsked, levelAmounts, levelOf, livingHere, ownedNow, saidMuch } from './belongings.ts'
import { blankCabinet } from './cabinets.ts'
import { emptyLifestyle } from './intakeLifestyle.ts'
import { likelyThings } from './needLandings.ts'
import { shortBy, storageNeed, storageRows, totalsText, verdictOf } from './storageCheck.ts'

const family = { adults: 2, children: 1, elders: 0 }

function cabinet(id: number, space: string, name: string, more: Partial<Cabinet> = {}): Cabinet {
  return { ...blankCabinet(space), id, name, widthCm: 180, depthCm: 60, holds: 'clothes', clientNote: '', addedByClient: false, needsReview: false, createdAt: '2026-12-28T00:00:00Z', ...more }
}

describe('what a family owns', () => {
  it('starts from who the first meeting said lives there, then the survey', () => {
    const household = { ...blankAnswer('household'), picked: ['adults:2', 'children:1'] }
    const intake = { ...emptyLifestyle, adults: 4, storage: ['books'] }
    expect(livingHere(household, intake)).toEqual({ people: family, source: '第一次見面' })
    expect(livingHere(undefined, intake)).toEqual({ people: { adults: 4, children: 0, elders: 0 }, source: '需求調查' })
    expect(livingHere(undefined, null).source).toBe('')
    expect(saidMuch(undefined, intake)).toEqual(['books'])
    expect(saidMuch({ ...blankAnswer('storage'), picked: ['clothes'] }, intake)).toEqual(['clothes'])
  })

  it('suggests common amounts, more where the client said there is much, and keeps what was asked', () => {
    const groups = groupsFor(family, {})
    expect(groups.map(({ ask }) => ask)).toEqual(['大人的衣服', '小孩的衣服', '鞋子', '書', '換季的棉被', '廚房小家電'])
    expect(ownedNow(groups, family, [], {})).toMatchObject({ adultHanging: 100, childFolded: 40, shoes: 20, books: 100, bedding: 3, appliances: 4 })
    const saved = { shoes: 34 }
    const owned = ownedNow(groups, family, ['books'], saved)
    expect(owned).toMatchObject({ shoes: 34, books: 300 })
    const [adults, , shoes] = groups
    expect([isAsked(shoes, saved), isAsked(adults, saved), levelOf(shoes, family, owned)]).toEqual([true, false, undefined])
    expect(levelOf(shoes, family, levelAmounts(shoes, family, 'many'))).toBe('many')
  })
})

describe('is there enough storage', () => {
  const owned = ownedNow(groupsFor(family, {}), family, [], {})

  it('compares each kind and names the space that falls short', () => {
    const cabinets = [cabinet(1, '主臥', '衣櫃'), cabinet(2, '玄關', '鞋櫃', { widthCm: 60, depthCm: 38, toCeiling: false, heightCm: 100, holds: 'shoes' })]
    const rows = storageRows(owned, { shoes: 20 }, family, cabinets, ['主臥', '玄關'])
    const [hanging, folded, shoes, books] = rows
    expect(hanging).toMatchObject({ key: 'hanging:adults', title: '要掛的衣服', owned: 120, need: 480, have: 170, place: '主臥' })
    expect(verdictOf(hanging, true)).toBe('少 3.1 公尺吊桿')
    expect(verdictOf(folded, true)).toBe('少 0.6 公尺層板')
    expect(shoes).toMatchObject({ need: 20, have: 8, place: '玄關' })
    expect(storageNeed(shoes)).toEqual({ space: '玄關', text: '收納要放得下鞋子，還差約 12 雙（家裡約 20 雙）', priority: 'want', sourceKey: 'storage:shoes' })
    expect(verdictOf(books, true)).toBe('還沒有位置，要 2.5 公尺層板')
    expect(storageNeed(books)).toMatchObject({ space: '客廳', text: '收納要放得下書，還沒留位置' })
    expect(storageNeed(hanging).text).toMatch(/^收納要放得下掛的衣服，還差約 \d+ 件$/)
    expect([shoes.asked, books.asked]).toEqual([true, false])
    expect(verdictOf(shoes, false)).toBe('要留 20 雙')
    expect(totalsText(cabinets)).toBe('吊桿約 1.7 公尺、層板約 6.0 公尺、鞋約 8 雙')
  })

  it('keeps a child with an own room apart from the parents', () => {
    const rows = storageRows(owned, { shoes: 20 }, family, [cabinet(1, '主臥', '衣櫃', { widthCm: 600 }), cabinet(2, '小孩房', '衣櫃', { widthCm: 60 })], [])
    expect(rows.filter(({ key }) => key.startsWith('hanging')).map((row) => [row.title, row.place, shortBy(row)])).toEqual([['大人要掛的衣服', '主臥', 0], ['小孩要掛的衣服', '小孩房', 24]])
  })

  it('names the cabinet that could not be counted instead of hiding it', () => {
    const rows = storageRows(owned, { shoes: 20 }, family, [cabinet(1, '主臥', '衣櫃', { widthCm: null }), cabinet(2, '主臥', '高櫃', { holds: undefined })], [])
    expect(rows[0]).toMatchObject({ have: 0, place: '主臥' })
    expect(rows[0].missing.map(({ name }) => name)).toEqual(['衣櫃'])
    expect([shortBy(rows[0]), verdictOf(rows[0], true)]).toEqual([0, '櫃子還沒算'])
  })

  it('writes a need that the need list can land on a cabinet', () => {
    const [hanging] = storageRows(owned, { shoes: 20 }, family, [cabinet(1, '主臥', '衣櫃')], [])
    const wardrobe = { kind: 'cabinet' as const, id: 1, space: '主臥', name: '衣櫃', facts: [] }
    expect(likelyThings({ ...storageNeed(hanging), landings: [] }, [wardrobe])).toEqual([wardrobe])
  })
})
