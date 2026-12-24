import { describe, expect, it } from 'vitest'
import { coverPlace, spotAt } from './photoMark.ts'

describe('the marked place on a photo', () => {
  it('is kept as a share of the photo, inside its edges', () => {
    const box = { left: 10, top: 20, width: 200, height: 400 }
    expect(spotAt(60, 120, box)).toEqual({ x: 0.25, y: 0.25 })
    expect(spotAt(0, 900, box)).toEqual({ x: 0, y: 1 })
  })

  it('stays in the middle of a square crop until the photo runs out', () => {
    expect(coverPlace(3 / 4, 1, { x: 0.2, y: 0.5 })).toEqual({ position: '50% 50%', left: '20%', top: '50%' })
    expect(coverPlace(3 / 4, 1, { x: 0.2, y: 0.95 })).toEqual({ position: '50% 100%', left: '20%', top: '93.3%' })
    expect(coverPlace(4 / 3, 1, { x: 0, y: 0.4 })).toEqual({ position: '0% 50%', left: '0%', top: '40%' })
    expect(coverPlace(1, 1, { x: 0.3, y: 0.7 })).toEqual({ position: '50% 50%', left: '30%', top: '70%' })
  })
})
