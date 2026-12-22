import { describe, expect, it } from 'vitest'
import { parseWorkStandards } from './workStandards.ts'

describe('parseWorkStandards', () => {
  it('reads one line per standard and skips empty trades', () => {
    expect(parseWorkStandards([{ trade: ' 磁磚 ', text: ' 留縫 2 mm \n\n留縫 2 mm\n先排磚' }, { trade: '', text: ' ' }])).toEqual({ lists: [{ trade: '磁磚', lines: ['留縫 2 mm', '先排磚'] }] })
  })

  it('rejects incomplete, too long and repeated trades, also by another name', () => {
    expect(parseWorkStandards([{ trade: '', text: '留縫' }])).toEqual({ error: '施工要求請填工種' })
    expect(parseWorkStandards([{ trade: '磁磚', text: '' }])).toEqual({ error: '「磁磚」至少寫一條；沒有要求請刪除這個工種' })
    expect(parseWorkStandards([{ trade: '磁磚', text: '字'.repeat(61) }])).toEqual({ error: '「磁磚」每一項請在 60 字以內' })
    expect(parseWorkStandards([{ trade: '泥作', text: '留縫' }, { trade: '泥水師傅', text: '排磚' }])).toEqual({ error: '「泥水師傅」和前面的工種重複，請寫在同一格' })
  })
})
