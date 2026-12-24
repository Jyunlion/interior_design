import { describe, expect, it } from 'vitest'
import { closeUpZoom, isDoubleTap, keptOnStage, mostZoom, sheetFit } from './sheetView.ts'

const stage = { width: 390, height: 470 }

describe('sheetView', () => {
  it('fits the whole page and centres it', () => {
    const fit = sheetFit(stage, { width: 3400, height: 2400 })
    expect(fit.width).toBe(390)
    expect(Math.round(fit.height)).toBe(275)
    expect(keptOnStage({ zoom: 1, x: 90, y: -40 }, stage, fit)).toEqual({ zoom: 1, x: 0, y: (470 - fit.height) / 2 })
    expect(sheetFit(stage, { width: 0, height: 0 })).toEqual({ width: 0, height: 0 })
  })

  it('never lets a zoomed page leave a gap at the edge', () => {
    const fit = { width: 390, height: 275 }
    expect(keptOnStage({ zoom: 3, x: 50, y: -9999 }, stage, fit)).toEqual({ zoom: 3, x: 0, y: 470 - 825 })
  })

  it('zooms close enough to read the numbers of a large drawing, within reason', () => {
    expect(Math.round(mostZoom({ width: 390, height: 275 }, { width: 3400, height: 2400 }))).toBe(13)
    expect(mostZoom({ width: 390, height: 275 }, { width: 300, height: 200 })).toBe(4)
    expect(closeUpZoom(stage, { width: 390, height: 60 }, 13)).toBeCloseTo(470 / 60)
  })

  it('takes two quick taps on the same spot as a double tap', () => {
    const first = { x: 100, y: 100, at: 1000 }
    expect(isDoubleTap(first, { x: 110, y: 104, at: 1200 })).toBe(true)
    expect(isDoubleTap(first, { x: 110, y: 104, at: 1500 })).toBe(false)
    expect(isDoubleTap(first, { x: 200, y: 104, at: 1200 })).toBe(false)
    expect(isDoubleTap(null, first)).toBe(false)
  })
})
