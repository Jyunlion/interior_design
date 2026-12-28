import { describe, expect, it } from 'vitest'
import type { Need, NeedLine } from '../api/types.ts'
import { groupBySpace } from './clientList.ts'
import { spaceChoices } from './roomOffers.ts'
import { alreadyListed, mustsText, needBadge, needChanges, needsMessage, needStatusLabel, needsProgressText, unsettledMusts } from './needs.ts'
import { needGaps, needsCount } from './sheetSummaries.ts'

const line = (id: number, change: Partial<NeedLine> = {}): NeedLine => ({ id, space: '客廳', text: '大收納櫃', priority: 'must', note: '', addedByClient: false, skipReason: '', ...change })

const need = (id: number, change: Partial<Need> = {}): Need => ({
  id, space: '客廳', text: `需求 ${id}`, priority: 'must', sourceKey: '', clientNote: '', addedByClient: false, status: 'open', skipReason: '', needsReview: false, createdAt: '', ...change,
})

describe('needs list', () => {
  it('says what changed since the client last looked', () => {
    const before = [line(1), line(2, { text: '投影機' }), line(3, { text: '穿鞋椅' })]
    const after = [line(1, { space: '玄關', text: '頂天收納櫃', priority: 'want' }), line(3, { text: '穿鞋椅', skipReason: '走道太窄' }), line(4, { space: '廚房', text: '洗碗機' })]
    expect(needChanges(before, after)).toEqual([
      '「客廳：大收納櫃」改成「頂天收納櫃」',
      '「頂天收納櫃」從客廳移到玄關',
      '「玄關：頂天收納櫃」從「一定要」改成「想要」',
      '「客廳：穿鞋椅」這次不做：走道太窄',
      '新增「廚房：洗碗機」',
      '拿掉「客廳：投影機」',
    ])
    expect(needChanges(before, before)).toEqual([])
  })

  it('groups by space in the order spaces first appear', () => {
    const groups = groupBySpace([line(1), line(2, { space: '廚房' }), line(3)])
    expect(groups.map(({ space, lines }) => [space, lines.map(({ id }) => id)])).toEqual([['客廳', [1, 3]], ['廚房', [2]]])
  })

  it('treats the same words with other spacing as the same need, only within one space', () => {
    expect(alreadyListed([line(1)], { space: ' 客廳', text: '大 收納櫃 ' })).toBe(true)
    expect(alreadyListed([line(1)], { space: '主臥', text: '大收納櫃' })).toBe(false)
    expect(alreadyListed([line(1, { space: '全室' })], { space: ' ', text: '大收納櫃' })).toBe(true)
  })

  it('counts what is left of the musts', () => {
    const needs = [need(1), need(2, { status: 'planned' }), need(3, { priority: 'want' }), need(4, { status: 'skipped', skipReason: '太貴' })]
    expect(unsettledMusts(needs).map(({ id }) => id)).toEqual([1])
    expect(needsProgressText(needs)).toBe('共 4 項，處理了 2 項')
    expect(needGaps(needs)).toEqual([{ text: '「一定要」還有 1 項沒處理', ids: [1] }])
    expect(needGaps([need(2, { status: 'planned' })])).toEqual([])
    expect(needsCount(needs)).toBe('排進設計 1／3')
  })

  it('offers measured rooms first and typed spaces last, in an order that using them does not change', () => {
    const before = spaceChoices([], ['主臥', '和室'])
    expect(before.slice(0, 3)).toEqual(['主臥', '和室', '客廳'])
    expect(new Set(spaceChoices(['廚房', '和室'], ['主臥', '和室']))).toEqual(new Set(before))
    expect(spaceChoices(['書房', '廚房', '書房'], ['主臥', '和室'])).toEqual(['主臥', '和室', '書房', '廚房', '客廳', '餐廳', '次臥', '浴室', '陽台', '玄關', '全室'])
  })

  it('counts facts about the home apart from what has to be handled', () => {
    const cat = need(9, { text: '家裡有養貓', priority: 'fact' })
    expect(unsettledMusts([cat])).toEqual([])
    expect(needsProgressText([cat, need(1), need(2, { status: 'planned' })])).toBe('共 2 項，處理了 1 項（另有家裡狀況 1 項）')
    expect(needsProgressText([cat])).toBe('家裡狀況 1 項')
    expect(needChanges([line(1)], [line(1, { priority: 'fact' })])).toEqual(['「客廳：大收納櫃」從「一定要」改成「家裡狀況」'])
  })

  it('tells the client whether this is a first look or an update', () => {
    const caseData = { name: '王宅', clientName: '王太太' }
    expect(needsMessage(caseData, false)).toContain('有沒有漏掉或寫錯')
    expect(needsMessage(caseData, true)).toContain('需求清單有更新')
  })

  it('words a dislike as something to avoid, never as something to have', () => {
    const dislike = need(5, { text: '不要開放式廚房' })
    expect(needBadge(dislike)).toEqual({ tone: 'avoid', label: '一定不要' })
    expect(needBadge({ ...dislike, priority: 'want' })).toEqual({ tone: 'avoid', label: '不要' })
    expect(needStatusLabel(dislike, 'planned')).toBe('已避開')
    expect(needStatusLabel(dislike, 'skipped')).toBe('避不開')
    expect(needBadge(need(1))).toEqual({ tone: 'must', label: '一定要' })
    expect(needStatusLabel(need(1), 'planned')).toBe('已排進設計')
    expect(needBadge({ text: '不喜歡太亮的家', priority: 'fact' }).label).toBe('家裡狀況')
    expect(needBadge({ text: '有預算再做的不鏽鋼檯面', priority: 'budget' }).label).toBe('有預算再做')
  })

  it('keeps the chosen importance when a sentence starting with 不要 also asks for something', () => {
    for (const text of ['不要電視牆，放大餐桌', '不要電視牆改放大餐桌', '不要電視牆 放大餐桌', '不要浴缸，要淋浴間', '不要浴缸要淋浴間', '不想要隔間，想要開放式', '不要忘記留掃地機器人的位置']) {
      expect([text, needBadge({ text, priority: 'must' }).label, needBadge({ text, priority: 'want' }).label, needStatusLabel({ text, priority: 'must' }, 'planned')]).toEqual([text, '一定要', '想要', '已排進設計'])
    }
    for (const text of ['不要開放式廚房', '不要玻璃，怕小孩撞到', '不要大理石、不要亮面', '不要 IKEA 系統櫃', '避免直吹，不想對著床']) {
      expect([text, needBadge({ text, priority: 'must' }).label, needStatusLabel({ text, priority: 'must' }, 'planned')]).toEqual([text, '一定不要', '已避開'])
    }
    expect(needBadge({ text: '不要浴缸', priority: 'budget' }).label).toBe('有預算再做')
    expect(needStatusLabel({ text: '不要浴缸', priority: 'budget' }, 'planned')).toBe(needStatusLabel({ text: '不要浴缸', priority: 'want' }, 'planned'))
    expect(needChanges([line(1, { text: '不要浴缸' })], [line(1, { text: '不要浴缸', priority: 'want' })])).toEqual(['「客廳：不要浴缸」從「一定不要」改成「不要」'])
  })

  it('names what the open musts are', () => {
    const dislike = need(5, { text: '不要開放式廚房' })
    expect([mustsText([need(1)]), mustsText([dislike]), mustsText([need(1), dislike])]).toEqual(['「一定要」', '「一定不要」', '「一定要」和「一定不要」'])
  })
})
