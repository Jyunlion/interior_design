import { describe, expect, it } from 'vitest'
import { distance, oklabOf, rgbOf, textOn } from './colorMath.ts'
import { suggestedColorName } from './colorNames.ts'
import { colorAt, dominantColors, type Pixels } from './dominantColors.ts'

function striped(...stripes: [hex: string, rows: number][]): Pixels {
  const width = 100
  const rows = stripes.flatMap(([hex, count]) => Array.from({ length: count }, () => rgbOf(hex)))
  const data = new Uint8ClampedArray(rows.flatMap((rgb) => Array.from({ length: width }, () => [...rgb, 255]).flat()))
  return { data, width, height: rows.length }
}

function near(found: string[], hex: string): boolean {
  return found.some((other) => distance(oklabOf(rgbOf(other)), oklabOf(rgbOf(hex))) < 0.03)
}

describe('dominantColors', () => {
  it('lists the big surfaces first and keeps a small accent', () => {
    const found = dominantColors(striped(['#efe8da', 60], ['#c8a27a', 30], ['#34544a', 8], ['#c1432b', 2]))
    expect(found).toHaveLength(4)
    expect(found[0]).toBe('#efe8da')
    expect(found[1]).toBe('#c8a27a')
    expect(near(found, '#34544a') && near(found, '#c1432b')).toBe(true)
  })

  it('gives at most six colours however busy the photo is', () => {
    const stripes = Array.from({ length: 24 }, (_, index): [string, number] => [`#${((index * 700_001) % 0xffffff).toString(16).padStart(6, '0')}`, 4])
    expect(dominantColors(striped(...stripes))).toHaveLength(6)
  })

  it('treats nearly equal shades as one colour', () => {
    expect(dominantColors(striped(['#efe8da', 50], ['#eee7d9', 50]))).toHaveLength(1)
  })
})

describe('colorAt', () => {
  it('reads the colour under the finger and stays inside the photo', () => {
    const photo = striped(['#efe8da', 50], ['#34544a', 50])
    expect(colorAt(photo, 0.5, 0.2)).toBe('#efe8da')
    expect(colorAt(photo, 0.5, 0.9)).toBe('#34544a')
    expect(colorAt(photo, 1.4, 1.4)).toBe('#34544a')
    expect(colorAt(photo, -1, -1)).toBe('#efe8da')
  })
})

describe('suggestedColorName', () => {
  it('says what a designer would call it and does not repeat a name', () => {
    expect(suggestedColorName('#c9a37c')).toBe('橡木')
    expect(suggestedColorName('#33534b')).toBe('墨綠')
    expect(suggestedColorName('#788270')).toMatch(/綠$/)
    expect(suggestedColorName('#c9a37c', ['橡木'])).not.toBe('橡木')
  })
})

describe('textOn', () => {
  it('keeps the name readable on light and dark colours', () => {
    expect(['#f3eee4', '#c8a27a', '#6b4a32', '#2b2b2b'].map(textOn)).toEqual(['#000', '#000', '#fff', '#fff'])
  })
})
