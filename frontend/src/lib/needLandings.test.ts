import { describe, expect, it } from 'vitest'
import type { LandingThing, Need, NeedLanding } from '../api/types.ts'
import { bookNeeds, changeText, groupedThings, landingSummaries, landingsToCheck, likelyThings, thingName } from './needLandings.ts'

const thing = (kind: LandingThing['kind'], space: string, name: string, change: Partial<LandingThing> = {}): LandingThing => ({ kind, id: 1, space, name, facts: [], ...change })
const need = (space: string, text: string, change: Partial<Need> = {}): Need => ({ id: 1, space, text, priority: 'must', sourceKey: '', clientNote: '', addedByClient: false, status: 'open', skipReason: '', needsReview: false, createdAt: '', ...change })
const landing = (space: string, name: string, change: Partial<NeedLanding> = {}): NeedLanding => ({ id: 5, needId: 1, kind: 'cabinet', targetId: 1, space, name, facts: [], ...change })

const things = [
  thing('selection', '客廳', '地板'),
  thing('cabinet', '主臥', '衣櫃'),
  thing('cabinet', '客廳', '電視櫃', { id: 2 }),
  thing('outlet', '主臥', '床頭 插座'),
  thing('outlet', '廚房', '檯面 插座', { id: 2 }),
  thing('item', '', '廚房 洗碗機', { furnishing: true }),
  thing('drawing', '', '平面配置圖'),
]
const names = (found: LandingThing[]) => found.map(thingName)

describe('likelyThings', () => {
  it('puts the same words in the same space first', () => {
    expect(names(likelyThings(need('主臥', '衣服要收得下，衣櫃要到頂'), things))[0]).toBe('主臥 衣櫃')
    expect(names(likelyThings(need('廚房', '要有洗碗機'), things))[0]).toBe('廚房 洗碗機')
  })

  it('understands what a need is about without the same words', () => {
    expect(names(likelyThings(need('主臥', '手機充電要方便'), things))).toEqual(['主臥 床頭 插座'])
    expect(names(likelyThings(need('全室', '動線要順'), things))).toEqual(['平面配置圖'])
  })

  it('offers nothing when nothing fits and leaves out what is linked', () => {
    expect(likelyThings(need('浴室', '不要有異味'), things)).toEqual([])
    expect(names(likelyThings(need('主臥', '大衣要掛得下', { landings: [landing('主臥', '衣櫃')] }), things))).toEqual([])
  })
})

describe('groupedThings', () => {
  it('lists the space of the need first and the rest by kind', () => {
    expect(groupedThings(need('主臥', '好睡'), things).map(({ name, things: listed }) => [name, listed.length])).toEqual([['主臥的', 2], ['選材', 1], ['櫃體', 1], ['開關插座', 1], ['家電家具', 1], ['圖面', 1]])
  })
})

describe('what happened to a landing', () => {
  it('says what it was and what it is now', () => {
    expect(changeText({ was: ['寬 180 cm'], now: ['寬 120 cm'] })).toBe('寬 180 cm → 寬 120 cm')
    expect(changeText({ was: ['五金：升降衣桿'] })).toBe('拿掉了五金：升降衣桿')
    expect(changeText({ was: ['選定：橡木'], now: ['業主都不要，要再找'] })).toBe('業主都不要，要再找')
    expect(changeText({})).toBe('')
  })

  it('tells on the row what was lost or changed', () => {
    const landings = [landing('主臥', '衣櫃', { was: ['寬 180 cm'], now: ['寬 120 cm'] }), landing('主臥', '床頭 插座', { gone: true })]
    expect(landingSummaries({ landings })).toEqual([
      { text: '做在：主臥 衣櫃', warn: false },
      { text: '「主臥 衣櫃」改過，看一下還做不做得到', warn: true },
      { text: '接的「主臥 床頭 插座」刪掉了', warn: true },
    ])
    expect(landingsToCheck([need('主臥', '好睡', { landings }), need('主臥', '安靜', { landings: [landing('主臥', '衣櫃')] })])).toHaveLength(1)
  })
})

describe('bookNeeds', () => {
  it('writes for the client where each need went, without facts, prices or deleted things', () => {
    const needs = [
      need('主臥', '衣服要掛得下', { status: 'planned', landings: [landing('主臥', '衣櫃'), landing('主臥', '舊衣架', { gone: true })] }),
      need('主臥', '要好打掃', { id: 2, status: 'planned' }),
      need('主臥', '更衣室', { id: 3, status: 'skipped', skipReason: '坪數不夠' }),
      need('客廳', '不要玻璃', { id: 4, status: 'planned' }),
      need('客廳', '要有投影', { id: 5 }),
      need('全室', '家裡有養貓', { id: 6, priority: 'fact' }),
    ]
    expect(bookNeeds(needs, (text) => text)).toEqual([
      {
        space: '主臥',
        needs: [
          { id: 1, text: '衣服要掛得下', where: '', detail: '主臥 衣櫃' },
          { id: 2, text: '要好打掃', where: '已排進設計', detail: '' },
          { id: 3, text: '更衣室', where: '這次不做', detail: '坪數不夠' },
        ],
      },
      { space: '客廳', needs: [{ id: 4, text: '不要玻璃', where: '已避開', detail: '' }, { id: 5, text: '要有投影', where: '還在討論', detail: '' }] },
    ])
  })
})
