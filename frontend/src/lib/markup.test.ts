import { describe, expect, it } from 'vitest'
import { arrowHead, ellipseFor, fitSize, isMeaningful, lineWidthFor, toCanvasPoint } from './markup.ts'

describe('photo markup geometry', () => {
  it('fits large photos within the max side and keeps small ones', () => {
    expect(fitSize(4000, 3000)).toEqual({ width: 2000, height: 1500 })
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 })
  })

  it('scales the line with the photo', () => {
    expect(lineWidthFor(2000, 1500)).toBe(13)
    expect(lineWidthFor(300, 200)).toBe(4)
  })

  it('maps a touch on the shown canvas to canvas pixels', () => {
    expect(toCanvasPoint(150, 120, { left: 100, top: 100, width: 200, height: 150 }, { width: 2000, height: 1500 })).toEqual({ x: 500, y: 200 })
  })

  it('draws a circle inside the dragged box and an arrow head at the end', () => {
    expect(ellipseFor({ x: 10, y: 50 }, { x: 110, y: 10 })).toEqual({ cx: 60, cy: 30, rx: 50, ry: 20 })
    const [left, right] = arrowHead({ x: 0, y: 0 }, { x: 100, y: 0 }, 10)
    expect(left.x).toBeLessThan(100)
    expect(right.x).toBeLessThan(100)
    expect(left.y).toBeCloseTo(-right.y)
  })

  it('ignores taps that would leave a dot', () => {
    expect(isMeaningful({ tool: 'arrow', color: 'red', points: [{ x: 0, y: 0 }, { x: 3, y: 4 }] }, 10)).toBe(false)
    expect(isMeaningful({ tool: 'circle', color: 'red', points: [{ x: 0, y: 0 }, { x: 30, y: 40 }] }, 10)).toBe(true)
    expect(isMeaningful({ tool: 'pen', color: 'red', points: [{ x: 0, y: 0 }] }, 10)).toBe(false)
  })
})
