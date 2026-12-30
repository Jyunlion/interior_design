import { describe, expect, it } from 'vitest'
import type { Selection } from '../api/types.ts'
import { missingTrades, openTrades, suggestedTrade, tradeChoices } from './selectionTrades.ts'

function selection(id: number, patch: Partial<Selection>): Selection {
  return { id, caseId: 1, location: '', item: '地磚', spec: '灰', note: '', trade: '', photoIds: [], status: 'confirmed', confirmedAt: null, confirmedBy: '', createdAt: '', ...patch }
}

describe('selection trades', () => {
  it.each([
    ['客浴地磚', '泥作'],
    ['木紋磚', '泥作'],
    ['牆面漆', '油漆'],
    ['木皮', '木作'],
    ['木地板', '地板'],
    ['衣櫃把手', '系統櫃'],
    ['面盆龍頭', '水電'],
    ['石材檯面', '廚具'],
    ['窗簾', '窗簾'],
    ['更換老舊給水管', '水電'],
    ['沙發', ''],
    ['', ''],
  ])('guesses %s as %s', (item, trade) => {
    expect(suggestedTrade({ location: '', item }, [], [])).toBe(trade)
  })

  it('uses the wording of a scheduled crew that fits', () => {
    expect(suggestedTrade({ location: '', item: '木地板' }, [], ['泥作', '木工'])).toBe('木工')
    expect(suggestedTrade({ location: '', item: '嵌燈' }, [], ['水電工程'])).toBe('水電工程')
  })

  it('reuses the trade already set for the same item, the same place first', () => {
    const known = [selection(1, { location: '主臥', trade: '石材' }), selection(2, { location: '客浴', trade: '防水' })]
    expect(suggestedTrade({ location: '客浴', item: '地磚' }, known, [])).toBe('防水')
    expect(suggestedTrade({ location: '後陽台', item: '地磚' }, known, [])).toBe('石材')
  })

  it('lists scheduled trades first without repeating the same trade', () => {
    expect(openTrades([{ trade: '水電工程', doneAt: null }, { trade: '水電', doneAt: null }, { trade: '拆除', doneAt: '2026-12-01' }])).toEqual(['水電工程'])
    expect(tradeChoices(['水電工程', '玻璃'])).toEqual(['水電工程', '玻璃', '泥作', '油漆', '木作', '系統櫃'])
  })

  it('flags only selections without a trade that a scheduled crew probably needs', () => {
    const rows = [selection(1, {}), selection(2, { item: '壁磚', trade: '泥作' }), selection(3, { status: 'declined' }), selection(4, { item: '牆面漆' }), selection(5, { item: '沙發' })]
    expect([...missingTrades(rows, ['泥作工程'])]).toEqual([[1, '泥作工程']])
    expect(missingTrades(rows, []).size).toBe(0)
  })
})
