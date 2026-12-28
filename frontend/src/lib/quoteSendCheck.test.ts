import { describe, expect, it } from 'vitest'
import type { CaseCashGap } from '../api/cashGap.ts'
import type { Door, Measurement, SurfaceFinish } from '../api/types.ts'
import { airconQuote } from './airconQuote.ts'
import { cabinetQuote } from './cabinetQuote.ts'
import type { EstimateComparison } from './estimateCompare.ts'
import { blankItem, type DraftItem } from './items.ts'
import type { QuoteList } from './listQuote.ts'
import { sendFindings, type SendCheckInput, someOf, undecidedForPrice } from './quoteSendCheck.ts'

const line = (over: Partial<DraftItem>): DraftItem => ({ ...blankItem(''), unit: '台', quantity: '1', unitPrice: '1000', ...over })
const quiet: SendCheckInput = { drafts: [], exclusions: [], leftOut: [], studioGaps: [], comparison: null, unusedCredit: 0, milestones: [], isRevision: false, usualTitle: '', remembered: ['milestones'], loaded: { lists: [] } }
const listed = (list: QuoteList, kind: string, count: number, unit: string) => ({ list, listed: { counts: [{ kind, unit, count, spaces: [{ space: '主臥', count }] }], note: '' } })
const found = (over: Partial<SendCheckInput>) => sendFindings({ ...quiet, ...over }).map(({ kind, keys }) => [kind, ...keys])
const gapOf = (amount: number) => ({ lowest: { on: '2027-01-20', amount }, suggestions: [], leftOut: [] }) as unknown as CaseCashGap

describe('sendFindings', () => {
  it('is quiet when there is nothing, even if usual items may be missing', () => {
    expect(found({ usualTitle: '可能漏了 2 項' })).toEqual([])
    expect(found({ usualTitle: '可能漏了 2 項', unusedCredit: 50000 })).toEqual([['credit', 'credit:50000'], ['usual', 'usual']])
  })

  it('asks again about a counted list when the count changes, not about a measured one', () => {
    const aircons = { lists: [listed(airconQuote, '壁掛式 2.8 kW', 2, '台')] }
    const cabinets = { lists: [listed(cabinetQuote, '系統櫃 高櫃', 240, '尺')] }
    expect(found({ loaded: aircons, remembered: ['milestones', 'list:aircon:壁掛式2.8kw:2'] })).toEqual([])
    expect(found({ loaded: aircons, remembered: ['milestones', 'list:aircon:壁掛式2.8kw:1'] })).toEqual([['list', 'list:aircon:壁掛式2.8kw:2']])
    expect(found({ loaded: cabinets, remembered: ['milestones', 'list:cabinet:系統櫃高櫃'] })).toEqual([])
  })

  it('says when the list changed after it went into the quote', () => {
    const drafts = [line({ name: '壁掛式冷氣', aircon: { kind: '壁掛式 2.8 kW', count: 1 } })]
    expect(found({ drafts, loaded: { lists: [listed(airconQuote, '壁掛式 2.8 kW', 2, '台')] } })).toEqual([['changed', 'changed:aircon:壁掛式 2.8 kW:2']])
  })

  it('mentions the advance again only when it grows by ten thousands', () => {
    const cash = (amount: number, remembered: string[] = []) => found({ milestones: null, remembered, loaded: { lists: [], gap: gapOf(amount) } })
    expect(cash(-999)).toEqual([])
    expect(cash(-120000)).toEqual([['cash', 'cash:12']])
    expect(cash(-118000, ['cash:12'])).toEqual([])
    expect(cash(-131000, ['cash:12'])).toEqual([['cash', 'cash:14']])
  })

  it('mentions being over the estimate again only for another estimate or a bigger difference', () => {
    const over = (version: number, amount: number) => found({ comparison: { version, over: amount } as EstimateComparison, remembered: ['milestones', 'over:1:3'] })
    expect(over(1, 28000)).toEqual([])
    expect(over(1, 32000)).toEqual([['estimate', 'over:1:4']])
    expect(over(2, 5000)).toEqual([['estimate', 'over:2:1']])
    expect(found({ isRevision: true, comparison: { version: 1, over: 50000 } as EstimateComparison })).toEqual([])
  })
})

describe('undecidedForPrice', () => {
  const room = (name: string) => ({ name, lengthCm: 300, widthCm: 300, heightCm: 260 }) as Measurement
  const finish = (space: string, surface: SurfaceFinish['surface'], material: string): SurfaceFinish => ({ id: 1, space, surface, part: '', widthCm: 0, heightCm: 0, selectionId: 0, material, wastePercent: 0, skipped: false })

  it('ignores a surface nobody uses the schedule for', () => {
    expect(undecidedForPrice({ surfaces: { rooms: [room('主臥'), room('客廳')], choices: [], finishes: [] } })).toEqual([])
    expect(undecidedForPrice({ surfaces: { rooms: [room('主臥'), room('客廳')], choices: [], finishes: [finish('客廳', 'floor', '超耐磨地板')] } })).toEqual(['主臥地板的材料'])
  })

  it('names a chosen surface nobody measured', () => {
    expect(undecidedForPrice({ surfaces: { rooms: [], choices: [], finishes: [finish('書房', 'floor', '超耐磨地板')] } })).toEqual(['書房地板的面積'])
  })

  it('says the room once when the kind already names it', () => {
    const door = (space: string, kind: string) => ({ space, kind, finish: '' }) as Door
    expect(undecidedForPrice({ doors: [door('浴室', '浴室門'), door('主臥', '房間門')] })).toEqual(['浴室門的材質', '主臥房間門的材質'])
  })

  it('shortens a long list', () => {
    expect(someOf(['甲', '乙', '丙'])).toBe('甲、乙、丙')
    expect(someOf(['甲', '乙', '丙', '丁'])).toBe('甲、乙、丙 等 4 項')
  })
})
