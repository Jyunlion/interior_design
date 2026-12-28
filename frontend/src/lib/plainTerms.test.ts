import { describe, expect, it } from 'vitest'
import { itemTexts, plainTerms } from './plainTerms.ts'

const found = (...texts: string[]) => plainTerms(texts).map(({ term }) => term)

describe('plainTerms', () => {
  it('explains the board and cabinet words that are on the page', () => {
    expect(found('E1 V313 塑合板', '系統櫃', '半高櫃')).toEqual(['V313', '塑合板', 'E0、E1', '系統櫃', '半高櫃'])
    expect(found('電器高櫃', '同櫃型')).toEqual(['櫃型', '高櫃'])
  })

  it('explains the door hardware, and a soft hinge only once', () => {
    expect(found('往內推，鉸鏈在左', '地上門止')).toEqual(['鉸鏈', '門止'])
    expect(found('緩衝鉸鏈')).toEqual(['緩衝鉸鏈'])
  })

  it('explains the kinds of air conditioners and the drain pump', () => {
    expect(found('吊隱式', '床尾上方', '排水器抽水', '220V 專用迴路')).toEqual(['吊隱式', '排水器', '專用迴路'])
    expect(found('嵌入式', '自然排水')).toEqual(['嵌入式'])
  })

  it('says nothing about words everyone knows or model numbers that only look alike', () => {
    expect(found('米白壁磚', '型號 E10', '白 mrq1e1x', 'HE0 把手', '編號 A1B')).toEqual([])
  })

  it('explains wall thickness and the units a quote is priced in', () => {
    const line = { name: '新砌 1/2B 磚牆', brandModel: '', note: '含粉光', unit: '坪' }
    expect(plainTerms(itemTexts(line)).map(({ term }) => term)).toEqual(['1/2B 磚牆', '粉光'])
    expect(plainTerms(itemTexts({ ...line, name: '1B 磚牆', note: '' })).map(({ term }) => term)).toEqual(['1B 磚牆'])
    expect(plainTerms(itemTexts({ ...line, name: '玻璃', note: '剛才量過', unit: '才' })).map(({ term }) => term)).toEqual(['才'])
    expect(found('做到完工才能拆', '寬 60 尺寸另計', '編號 11B2')).toEqual([])
  })
})
