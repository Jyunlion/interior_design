import { describe, expect, it } from 'vitest'
import type { NeedInput, NeedList } from '../api/types.ts'
import { emptyLifestyle } from './intakeLifestyle.ts'
import { needSuggestions } from './needSuggestions.ts'

const list = (change: Partial<NeedList['intake']> = {}, rooms: string[] = []): Pick<NeedList, 'needs' | 'rooms' | 'intake'> => ({
  needs: [], rooms, intake: { spaces: '', lifestyle: emptyLifestyle, ...change },
})

const short = (needs: NeedInput[]) => needs.map(({ space, text, priority }) => `${space}｜${text}｜${priority}`)

describe('needs suggested from the intake', () => {
  it('suggests nothing when the client filled in nothing', () => {
    expect(needSuggestions(list())).toEqual([])
  })

  it('turns the tapped rooms into wishes for those rooms', () => {
    expect(short(needSuggestions(list({ lifestyle: { ...emptyLifestyle, rooms: ['closet', 'kitchen'] } })))).toEqual(['廚房｜要重新規劃｜want', '更衣室｜想要有這一間｜want'])
  })

  it('puts written wishes under the space they name', () => {
    const spaces = '客廳：想要大收納櫃\n和室可以睡客人。書房和主臥要隔音；採光要好\n主臥'
    expect(short(needSuggestions(list({ spaces }, ['和室'])))).toEqual([
      '客廳｜想要大收納櫃｜want', '和室｜可以睡客人｜want', '全室｜書房和主臥要隔音｜want', '全室｜採光要好｜want', '主臥｜主臥｜want',
    ])
  })

  it('makes a problem a must and a wish a wish', () => {
    expect(short(needSuggestions(list({ spaces: '浴室會漏水\n主臥牆面有壁癌。廚房想要中島' })))).toEqual(['浴室｜會漏水｜must', '主臥｜牆面有壁癌｜must', '廚房｜想要中島｜want'])
  })

  it('turns the ticked answers into needs in the matching space', () => {
    const lifestyle = { ...emptyLifestyle, adults: 2, elders: 1, pets: ['cat'], cooking: 'daily', storage: ['clothes', 'hidden'], keepItems: ['piano'], keepNote: '祖母的櫃子', stylesLiked: ['nordic', 'cream'], stylesDisliked: ['luxury'], styleNote: '不要太暗' }
    expect(short(needSuggestions(list({ lifestyle })))).toEqual([
      '全室｜長輩 1 位同住｜fact', '全室｜家裡有養貓｜fact', '廚房｜下廚：幾乎每天｜fact', '主臥｜收納：衣服鞋包多｜want', '全室｜收納：喜歡收進櫃子｜want',
      '客廳｜保留或沿用鋼琴｜must', '全室｜保留或沿用：祖母的櫃子｜must', '全室｜喜歡的風格：北歐、奶油風｜want', '全室｜不要的風格：輕奢｜must', '全室｜不要太暗｜want',
    ])
  })

  it('leaves out what was brought in before, even after it was reworded, and what is already on the list', () => {
    const base = list({ spaces: '客廳要大收納櫃\n廚房要洗碗機\n主臥要更衣室' })
    const [first] = needSuggestions(base)
    const kept = { id: 1, clientNote: '', addedByClient: false, status: 'open' as const, skipReason: '', needsReview: false, createdAt: '' }
    const needs = [
      { ...kept, ...first, text: '電視牆做滿收納' },
      { ...kept, id: 2, space: '廚房', text: '要 洗碗機', priority: 'must' as const, sourceKey: '' },
    ]
    expect(short(needSuggestions({ ...base, needs }))).toEqual(['主臥｜要更衣室｜want'])
  })
})
