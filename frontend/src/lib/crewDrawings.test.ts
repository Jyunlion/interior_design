import { describe, expect, it } from 'vitest'
import type { CaseDocument } from '../api/types.ts'
import { crewDrawingLine, drawingsForCrew } from './crewDrawings.ts'
import { toggleTrade, tradesOf } from './drawingTrades.ts'

const drawing = (id: number, trades?: string[]) => ({ id, trades }) as CaseDocument

describe('drawingsForCrew', () => {
  it('splits drawings by the tags that match the crew trade', () => {
    const groups = drawingsForCrew([drawing(1), drawing(2, ['木作']), drawing(3, ['泥作', '水電工程']), drawing(4, [])], '水電')
    expect([groups.own, groups.untagged, groups.others].map((group) => group.map(({ id }) => id))).toEqual([[3], [1, 4], [2]])
  })
})

describe('crewDrawingLine', () => {
  it('names up to three drawings and counts the rest', () => {
    expect(crewDrawingLine([])).toBe('')
    expect(crewDrawingLine(['水電配置圖', '弱電圖'])).toBe('施工圖請先看：水電配置圖、弱電圖')
    expect(crewDrawingLine(['A', 'B', 'C', 'D'])).toBe('施工圖請先看：A、B、C等 4 份')
  })
})

describe('trade tags', () => {
  it('toggles a trade written differently and adds typed trades', () => {
    expect(toggleTrade(['水電工程'], '水電')).toEqual([])
    expect(tradesOf({ picked: ['水電'], other: '弱電、空調' })).toEqual(['水電', '弱電', '空調'])
  })
})
