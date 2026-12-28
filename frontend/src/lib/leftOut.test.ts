import { describe, expect, it } from 'vitest'
import type { LeftOutItem } from '../api/types.ts'
import { exclusionIdeas, maxExclusionLength, maxExclusions } from './exclusions.ts'
import { blankItem, type DraftItem } from './items.ts'
import { confirmLeftOut, pendingLines, reworded, withLeftOut, wordingConflicts, type GoneItem } from './leftOut.ts'

const draft = (name: string, more: Partial<DraftItem> = {}): DraftItem => ({ ...blankItem('木作'), name, ...more })
const drop = (item: DraftItem): GoneItem => ({ item, how: 'drop' })
const later = (item: DraftItem): GoneItem => ({ item, how: 'later' })
const nothing = { exclusions: [], leftOut: [] }

describe('withLeftOut', () => {
  it('words postponed and removed items differently, with the room when the name leaves it out', () => {
    const { exclusions, leftOut, proposed } = withLeftOut({ exclusions: ['窗簾'], leftOut: [] }, [later(draft('衣櫃', { space: '主臥', unitCost: '6400', note: '毛利低' })), drop(draft('客廳電視牆', { space: '客廳' }))], [])
    expect(exclusions).toEqual(['窗簾', '主臥・衣櫃（之後再做）', '客廳電視牆（這次不做）'])
    expect(proposed).toBe(2)
    expect(leftOut[0]).toEqual({ trade: '木作', name: '衣櫃', space: '主臥', how: 'later', left: 0, line: '主臥・衣櫃（之後再做）', pending: true })
  })

  it('says how much goes when the same item partly stays, and leaves deductions out', () => {
    const chair = draft('活動櫃', { quantity: '1.5', unit: '組' })
    expect(withLeftOut(nothing, [drop(chair), drop(chair), drop(draft('舊料折價', { deduction: true }))], [draft('活動櫃')]).exclusions).toEqual(['活動櫃 3 組（這次不做）'])
  })

  it('replaces what an earlier trial said about the same item', () => {
    const first = withLeftOut({ exclusions: ['窗簾'], leftOut: [] }, [later(draft('衣櫃'))], [])
    const second = withLeftOut(first, [drop(draft('衣櫃'))], [])
    expect(second.exclusions).toEqual(['窗簾', '衣櫃（這次不做）'])
    expect(second.leftOut).toHaveLength(1)
  })

  it('shares lines when the list is nearly full, and tells how many did not fit', () => {
    const written = Array.from({ length: maxExclusions - 2 }, (_, index) => `原本第 ${index} 條`)
    const gone = Array.from({ length: 30 }, (_, index) => drop(draft(`訂製收納櫃體編號${index + 10}`)))
    const { exclusions, leftOut, unwritten } = withLeftOut({ exclusions: written, leftOut: [] }, gone, [])
    expect(exclusions).toHaveLength(maxExclusions)
    expect(exclusions.every((line) => line.length <= maxExclusionLength)).toBe(true)
    expect(exclusions.at(-1)).toMatch(/、.*（這次不做）$/)
    expect(leftOut).toHaveLength(30)
    expect(unwritten).toBe(leftOut.filter(({ line }) => line === '').length)
    expect(unwritten).toBeGreaterThan(0)
  })

  it('shortens a name that does not fit in one line', () => {
    const [line] = withLeftOut(nothing, [drop(draft('長'.repeat(80)))], []).exclusions
    expect(line).toHaveLength(maxExclusionLength)
    expect(line).toMatch(/…（這次不做）$/)
  })

  it('does not suggest the same thing again', () => {
    const { exclusions } = withLeftOut(nothing, [later(draft('窗簾'))], [])
    expect(exclusionIdeas(exclusions, [], { past: [{ text: '窗簾', quotes: 3 }] })).not.toContain('窗簾')
  })
})

describe('wordingConflicts', () => {
  const wardrobe: LeftOutItem = { trade: '木作', name: '衣櫃', space: '主臥', how: 'drop', left: 0, line: '主臥・衣櫃（這次不做）', pending: true }
  const wording = { exclusions: ['家電', wardrobe.line], leftOut: [wardrobe] }

  it('flags the item only when that one is back, not a similar one', () => {
    expect(wordingConflicts(wording, [draft('衣櫃', { space: '次臥' }), draft('主臥衣櫃把手')])).toEqual([])
    const back = draft('衣櫃', { space: '主臥', trade: '系統櫃' })
    expect(wordingConflicts(wording, [back])).toEqual([{ exclusion: wardrobe.line, item: '衣櫃', key: back.key, onlyThis: true }])
  })

  it('counts the ones that never left', () => {
    const partly = { ...wording, leftOut: [{ ...wardrobe, left: 1 }] }
    const one = draft('衣櫃', { space: '主臥' })
    expect(wordingConflicts(partly, [one])).toEqual([])
    expect(wordingConflicts(partly, [one, draft('衣櫃', { space: '主臥' })])).toHaveLength(1)
  })

  it('follows a rewording, and knows what still waits for a yes', () => {
    const leftOut = reworded(wording.leftOut, wardrobe.line, '主臥衣櫃等明年')
    const next = { exclusions: ['家電', '主臥衣櫃等明年'], leftOut }
    expect(pendingLines(next)).toEqual(['主臥衣櫃等明年'])
    expect(pendingLines({ ...next, leftOut: confirmLeftOut(leftOut) })).toEqual([])
    expect(pendingLines({ ...next, exclusions: ['家電'] })).toEqual([])
    expect(wordingConflicts(next, [draft('衣櫃', { space: '主臥' })])).toHaveLength(1)
  })
})
