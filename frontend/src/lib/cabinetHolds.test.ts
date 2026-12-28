import { describe, expect, it } from 'vitest'
import { countCabinet, fitsText, holdsByName, problemText } from './cabinetHolds.ts'
import { blankCabinet } from './cabinets.ts'

const cabinet = { ...blankCabinet('主臥'), widthCm: 240, depthCm: 60 }

describe('what a cabinet holds', () => {
  it('counts rails, shelves and the quilt shelf of a wardrobe to the ceiling', () => {
    expect(countCabinet({ ...cabinet, holds: 'hanging' }).room).toEqual({ hanging: 456, bedding: 228 })
    expect(countCabinet({ ...cabinet, holds: 'clothes' }).room).toEqual({ hanging: 228, folded: 570, bedding: 228 })
    expect(fitsText({ ...cabinet, holds: 'clothes' })).toBe('約 55 件吊掛的衣服、140 件摺好的衣服、9 床棉被')
  })

  it('counts a shoe cabinet close to the published example of 40 to 50 pairs in 90 by 220', () => {
    expect(countCabinet({ ...cabinet, widthCm: 90, depthCm: 35, toCeiling: false, heightCm: 220, holds: 'shoes' }).room).toEqual({ shoes: 40 })
  })

  it('counts one rail in a low cabinet, no base under a wall cabinet and only reachable appliance shelves', () => {
    expect(countCabinet({ ...cabinet, toCeiling: false, heightCm: 120, holds: 'hanging' }).room).toEqual({ hanging: 228 })
    expect(countCabinet({ ...cabinet, form: '吊櫃', toCeiling: false, heightCm: 70, holds: 'books' }).room).toEqual({ books: 456 })
    expect(countCabinet({ ...cabinet, widthCm: 60, toCeiling: false, heightCm: 220, holds: 'appliances' }).room).toEqual({ appliances: 171 })
  })

  it('says why a cabinet is not counted instead of guessing', () => {
    const problems = [
      [{ ...cabinet, holds: undefined }, '還沒選主要放什麼'],
      [{ ...cabinet, widthCm: null, holds: 'shoes' as const }, '寬、深或高還沒填'],
      [{ ...cabinet, depthCm: 40, holds: 'clothes' as const }, '深 40 cm 太淺，衣服放不進去，要 50 cm 以上'],
      [{ ...cabinet, toCeiling: false, heightCm: 25, holds: 'books' as const }, '寬或高不夠放一層'],
    ] as const
    for (const [given, text] of problems) {
      const { room, problem } = countCabinet(given)
      expect(room).toBeNull()
      expect(problemText(given, problem)).toBe(text)
      expect(fitsText(given)).toBe('')
    }
  })

  it('tells the use from a plain name only', () => {
    expect(['鞋櫃', '衣櫃', '書櫃', '書桌', '電視櫃', '電器高櫃', '洗衣機上方吊櫃', '收納高櫃'].map(holdsByName)).toEqual(['shoes', 'clothes', 'books', 'other', 'other', 'appliances', 'other', undefined])
    expect(fitsText({ ...cabinet, holds: 'other' })).toBe('')
  })
})
