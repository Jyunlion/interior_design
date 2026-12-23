import { describe, expect, it } from 'vitest'
import { plainTerms } from './plainTerms.ts'

const found = (...texts: string[]) => plainTerms(texts).map(({ term }) => term)

describe('plainTerms', () => {
  it('explains the board and cabinet words that are on the page', () => {
    expect(found('E1 V313 塑合板', '系統櫃', '半高櫃')).toEqual(['V313', '塑合板', 'E0、E1', '系統櫃', '半高櫃'])
    expect(found('電器高櫃', '同櫃型')).toEqual(['櫃型', '高櫃'])
  })

  it('says nothing about words everyone knows or model numbers that only look alike', () => {
    expect(found('米白壁磚', '型號 E10')).toEqual([])
  })
})
