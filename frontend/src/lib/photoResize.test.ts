import { describe, expect, it } from 'vitest'
import { fitWithin, shouldShrink, shrinkPhoto } from './photoResize.ts'

describe('photo shrinking', () => {
  it('scales the longest edge down to the limit and keeps the ratio', () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 2400, height: 1800 })
    expect(fitWithin(3024, 4032)).toEqual({ width: 1800, height: 2400 })
    expect(fitWithin(1600, 1200)).toEqual({ width: 1600, height: 1200 })
  })

  it('only shrinks large photos', () => {
    expect(shouldShrink({ type: 'image/jpeg', size: 4_000_000 })).toBe(true)
    expect(shouldShrink({ type: 'image/jpeg', size: 800_000 })).toBe(false)
    expect(shouldShrink({ type: 'image/gif', size: 4_000_000 })).toBe(false)
  })

  it('returns the original file when it cannot be shrunk', async () => {
    const small = new File(['x'], 'a.jpg', { type: 'image/jpeg' })
    expect(await shrinkPhoto(small)).toBe(small)
  })
})
