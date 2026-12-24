import { describe, expect, it } from 'vitest'
import { type TileBox, tileBeside } from './tileGrid.ts'

const box = (left: number, top: number, width = 100, height = 100): TileBox => ({ left, top, right: left + width, bottom: top + height })

describe('tileBeside', () => {
  const grid = [box(0, 0), box(110, 0), box(220, 0), box(0, 110), box(110, 110)]

  it('goes along the reading order with the side arrows and stops at the ends', () => {
    expect(tileBeside(grid, 2, 'ArrowRight')).toBe(3)
    expect(tileBeside(grid, 3, 'ArrowLeft')).toBe(2)
    expect(tileBeside(grid, 0, 'ArrowLeft')).toBeNull()
    expect(tileBeside(grid, 4, 'ArrowRight')).toBeNull()
  })

  it('goes to the closest tile of the next row, also when that row is shorter or its tiles are wider', () => {
    expect(tileBeside(grid, 1, 'ArrowDown')).toBe(4)
    expect(tileBeside(grid, 2, 'ArrowDown')).toBe(4)
    expect(tileBeside(grid, 3, 'ArrowUp')).toBe(0)
    expect(tileBeside(grid, 0, 'ArrowUp')).toBeNull()
    expect(tileBeside([...grid, box(0, 260, 215, 160), box(225, 260, 215, 160)], 4, 'ArrowDown')).toBe(5)
  })

  it('leaves other keys alone', () => {
    expect(tileBeside(grid, 0, 'Enter')).toBeNull()
  })
})
