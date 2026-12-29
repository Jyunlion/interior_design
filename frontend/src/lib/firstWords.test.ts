import { describe, expect, it } from 'vitest'
import type { Need } from '../api/types.ts'
import { firstWordNeeds, startsLeftOut } from './firstWords.ts'
import { emptyLifestyle } from './intakeLifestyle.ts'

const intake = { spaces: '', lifestyle: emptyLifestyle }
const drafts = (caseNotes: string, change: Partial<Parameters<typeof firstWordNeeds>[0]> = {}) => firstWordNeeds({ needs: [], rooms: [], intake, caseNotes, ...change })
const lines = (caseNotes: string) => drafts(caseNotes).map(({ space, text, priority }) => `${space}|${text}|${priority}`)

describe('what was written while making the case', () => {
  it('becomes single needs with a space and an importance', () => {
    expect(lines('兩大一小，常下廚\n想要大餐桌、很多收納')).toEqual(['全室|兩大一小|fact', '全室|常下廚|fact', '全室|想要大餐桌|want', '全室|很多收納|want'])
    expect(lines('1. 主臥要更衣室，也要梳妝台\n- 主浴會漏水\n廚房一定要中島，有預算再做酒櫃；')).toEqual([
      '主臥|要更衣室|want', '主臥|也要梳妝台|want', '主浴|會漏水|must', '廚房|一定要中島|must', '全室|有預算再做酒櫃|budget',
    ])
  })

  it('keeps the size, layout and state of the house as facts, and what should change as a wish', () => {
    expect(lines('28 坪三房兩廳，屋齡 35 年老公寓，西曬，主臥 4 坪')).toEqual(['全室|28 坪三房兩廳|fact', '全室|屋齡 35 年老公寓|fact', '全室|西曬|fact', '主臥|4 坪|fact'])
    expect(lines('三房改兩房。格局想打通。西曬要遮。老屋有壁癌')).toEqual(['全室|三房改兩房|want', '全室|格局想打通|want', '全室|西曬要遮|want', '全室|老屋有壁癌|must'])
  })

  it('keeps together what only makes sense together', () => {
    expect(lines('客廳不要電視牆，放大餐桌')).toEqual(['客廳|不要電視牆，放大餐桌|want'])
    expect(lines('不要玻璃，怕小孩撞到。客廳、餐廳打通')).toEqual(['全室|不要玻璃，怕小孩撞到|want', '全室|客廳、餐廳打通|want'])
  })

  it('leaves her own remarks unticked', () => {
    const left = drafts('要中島，預算 200 萬，王姐介紹，有預算再做酒櫃').filter(startsLeftOut).map(({ text }) => text)
    expect(left).toEqual(['預算 200 萬', '王姐介紹'])
  })

  it('offers nothing that is on the list, also after it was reworded', () => {
    const [table, storage] = drafts('想要大餐桌、很多收納')
    const listed = { ...table, id: 1, text: '六人大餐桌', space: '餐廳' } as Need
    expect(drafts('想要大餐桌、很多收納', { needs: [listed] })).toEqual([storage])
    expect(drafts('要中島。要中島')).toHaveLength(1)
    expect(drafts('')).toEqual([])
    expect(drafts('要中島', { caseNotes: undefined })).toEqual([])
  })

  it('leaves out the survey answers copied into the notes, but keeps what she added', () => {
    const caseNotes = '新客需求調查\n預算：約 NT$ 1,500,000（150 萬）\n空間需求：客廳要大收納櫃\n和室可以睡客人\n下廚：幾乎每天\n陽台要曬得到衣服'
    expect(drafts(caseNotes, { intake: { ...intake, spaces: '客廳要大收納櫃\n和室可以睡客人' } }).map(({ space, text }) => `${space}|${text}`)).toEqual(['陽台|要曬得到衣服'])
  })
})
