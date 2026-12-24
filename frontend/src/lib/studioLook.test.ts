import { describe, expect, it } from 'vitest'
import { contrast, hexFromOklch, oklchOf } from './colorMath.ts'
import { lightBackgrounds, readable, studioHex, studioLook } from './studioLook.ts'
import { studioPalettes } from './studioPalettes.ts'

const channels = ['00', '33', '66', '99', 'cc', 'ff']
const everyShade = channels.flatMap((red) => channels.flatMap((green) => channels.map((blue) => `#${red}${green}${blue}`)))

describe('contrast and oklch', () => {
  it('matches the WCAG reference values', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21)
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2)
  })

  it('returns to the same colour', () => {
    for (const hex of everyShade) {
      const back = hexFromOklch(oklchOf(hex))
      const apart = [1, 3, 5].map((at) => Math.abs(Number.parseInt(hex.slice(at, at + 2), 16) - Number.parseInt(back.slice(at, at + 2), 16)))
      expect(Math.max(...apart), `${hex} → ${back}`).toBeLessThanOrEqual(6)
    }
  })
})

describe('studioLook', () => {
  it('keeps every text and background pair readable whatever colour is chosen', () => {
    for (const hex of [...everyShade, ...studioPalettes.map((palette) => palette.hex), '#7f7f7f', '#808080', '#ffff00', '#f5b800', '#0e5e57']) {
      const { primary, strong, soft, cover, onCover } = studioLook(hex)
      for (const shade of [primary, strong]) {
        for (const background of [...lightBackgrounds, soft]) {
          expect(contrast(shade, background), `${hex}: ${shade} on ${background}`).toBeGreaterThanOrEqual(readable)
        }
      }
      expect(contrast(cover, onCover), `${hex}: ${onCover} on cover ${cover}`).toBeGreaterThanOrEqual(readable)
      expect(contrast('#56645f', soft), `${hex}: muted text on ${soft}`).toBeGreaterThanOrEqual(readable)
      expect(contrast('#1c2b2d', soft)).toBeGreaterThanOrEqual(readable)
    }
  })

  it('leaves a readable colour as chosen and keeps a pale one on the cover', () => {
    expect(studioLook('#27415e')).toMatchObject({ primary: '#27415e', cover: '#27415e', onCover: '#ffffff' })
    const pale = studioLook('#d8c7ae')
    expect(pale).toMatchObject({ cover: '#d8c7ae', onCover: '#1c2b2d' })
    expect(pale.primary).not.toBe('#d8c7ae')
    expect(Math.abs(oklchOf(pale.primary).hue - oklchOf('#d8c7ae').hue)).toBeLessThan(0.1)
  })
})

describe('studioHex', () => {
  it('reads the usual ways to write a colour', () => {
    expect(['#27415E', '27415e', ' #ABC ', '＃２７４１５Ｅ'].map(studioHex)).toEqual(['#27415e', '#27415e', '#aabbcc', '#27415e'])
    expect(['', '#1234', 'red', '#27415g', '#27415e80'].map(studioHex)).toEqual([null, null, null, null, null])
  })
})
