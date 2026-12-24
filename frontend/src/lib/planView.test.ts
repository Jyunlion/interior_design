import { describe, expect, it } from 'vitest'
import { clamped, clustered, fitted, maxZoom, onPlan, onScreen, spreadZoom, zoomedAt } from './planView.ts'

const stage = { width: 400, height: 600 }
const image = { width: 2000, height: 1000 }
const fit = fitted(stage, image)

describe('the plan on the screen', () => {
  it('shows the whole drawing at first, with room around it for the pins at its edges', () => {
    expect(fit).toEqual({ width: 364, height: 182 })
    expect(clamped({ zoom: 1, x: 50, y: 0 }, stage, fit)).toEqual({ zoom: 1, x: 18, y: 226 })
  })

  it('never lets the drawing leave the screen while panning, beyond that room', () => {
    expect(clamped({ zoom: 4, x: 90, y: -900 }, stage, fit)).toEqual({ zoom: 4, x: 18, y: -134 })
  })

  it('keeps the spot under the fingers in place while zooming', () => {
    const view = { zoom: 2, x: -100, y: 30 }
    const at = { x: 120, y: 80 }
    const spot = onPlan(at, view, fit)
    const moved = onScreen(spot, zoomedAt(view, at, 5), fit)
    expect(moved.x).toBeCloseTo(at.x)
    expect(moved.y).toBeCloseTo(at.y)
  })

  it('has a middle to place a pin before the image is measured', () => {
    expect(onPlan({ x: 0, y: 0 }, { zoom: 1, x: 0, y: 0 }, { width: 0, height: 0 })).toEqual({ x: 0.5, y: 0.5 })
  })

  it('zooms a large drawing further than a small one', () => {
    expect(maxZoom(fit, { width: 3400, height: 1700 })).toBe(14)
    expect(maxZoom(fit, { width: 500, height: 250 })).toBe(4)
  })
})

describe('pins that overlap', () => {
  const marks = [
    { mark: 'a', at: { x: 10, y: 10 } },
    { mark: 'b', at: { x: 20, y: 10 } },
    { mark: 'c', at: { x: 200, y: 10 } },
  ]

  it('become one mark, and the selected pin stays by itself', () => {
    expect(clustered(marks, 26, () => false).map(({ members }) => members)).toEqual([['a', 'b'], ['c']])
    expect(clustered(marks, 26, (mark) => mark === 'a').map(({ members }) => members)).toEqual([['a'], ['b'], ['c']])
  })

  it('come apart at the zoom where the closest two no longer overlap', () => {
    const points = [{ x: 0.1, y: 0.1 }, { x: 0.125, y: 0.1 }]
    expect(spreadZoom(points, fit, 26)).toBeCloseTo(3.286)
    expect(spreadZoom([points[0], points[0]], fit, 26)).toBe(Infinity)
  })
})
