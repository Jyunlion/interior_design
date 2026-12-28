import { describe, expect, it } from 'vitest'
import { careGuideRules } from './careGuides.ts'
import { photoListRules } from './photoLists.ts'
import { moved, splitTyped, templateProblem, tooLongBy, writtenLines } from './tradeTemplates.ts'
import { workStandardRules } from './workStandards.ts'

const problem = (trade: string, lines: string[], others: string[] = [], rules = workStandardRules) => templateProblem({ trade, lines }, others, rules)
const many = (count: number) => Array.from({ length: count }, (_, i) => `第 ${i} 條`)

describe('trade templates', () => {
  it('keeps each written line once and leaves out blank ones', () => {
    expect(writtenLines([' 留縫 2 mm ', '', '留縫 2 mm', '先排磚'])).toEqual(['留縫 2 mm', '先排磚'])
  })

  it('says what is missing, too many or too long, and where', () => {
    expect(problem('磁磚', ['留縫'], ['水電'])).toBeNull()
    expect(problem('', ['留縫'])).toEqual({ at: 'trade', message: '請填工種' })
    expect(problem('磁磚', [])).toEqual({ at: 'lines', message: '至少寫一條；沒有要求請刪除這個工種' })
    expect(problem('磁磚', many(20))).toBeNull()
    expect(problem('磁磚', many(23))).toEqual({ at: 'lines', message: '最多 20 條，請刪掉 3 條' })
    expect(problem('磁磚', ['字'.repeat(60)])).toBeNull()
    expect(problem('磁磚', ['字'.repeat(61)])).toEqual({ at: 'lines', message: '每一條最多 60 字，標紅的請寫短一點' })
    expect(tooLongBy('字'.repeat(63), workStandardRules)).toBe(3)
  })

  it('keeps the limits of the photo lists and the care guides', () => {
    expect(problem('水電', many(13), [], photoListRules)?.message).toBe('最多 12 項，請刪掉 1 項')
    expect(problem('水電', ['字'.repeat(31)], [], photoListRules)?.at).toBe('lines')
    expect(problem('水電', many(9), [], careGuideRules)?.message).toBe('最多 8 點，請刪掉 1 點')
    expect(problem('水電', ['字'.repeat(81)], [], careGuideRules)?.at).toBe('lines')
  })

  it('refuses a trade listed twice, for standards also by another name', () => {
    expect(problem('泥水師傅', ['排磚'], ['泥作'])).toEqual({ at: 'trade', message: '「泥水師傅」和已經有的工種重複，請加在那一列' })
    expect(problem('水電', ['試壓表'], ['水電'], photoListRules)?.at).toBe('trade')
    expect(problem('泥水師傅', ['防水層'], ['泥作'], photoListRules)).toBeNull()
  })

  it('splits typed or pasted text into lines and keeps the caret where it was', () => {
    expect(splitTyped('留縫\n', 3)).toEqual({ texts: ['留縫', ''], active: 1, caret: 0 })
    expect(splitTyped('留縫\n先排磚', 3)).toEqual({ texts: ['留縫', '先排磚'], active: 1, caret: 0 })
    expect(splitTyped('留縫\r\n\r\n先排磚\r\n收邊', 13)).toEqual({ texts: ['留縫', '先排磚', '收邊'], active: 2, caret: 2 })
    expect(splitTyped('\n', 1)).toEqual({ texts: [''], active: 0, caret: 0 })
  })

  it('moves one line past its neighbour', () => {
    expect(moved(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b'])
    expect(moved(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
  })
})
