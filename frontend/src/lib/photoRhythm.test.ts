import { describe, expect, it } from 'vitest'
import { photoRows } from './photoRhythm.ts'

const sizes = (count: number) => photoRows(Array.from({ length: count }, (_, index) => index)).map((row) => row.length)

describe('photoRows', () => {
  it('keeps every photo once and in order, in rows of one to three', () => {
    for (let count = 0; count <= 40; count++) {
      const photos = Array.from({ length: count }, (_, index) => index)
      const rows = photoRows(photos)
      expect(rows.flat()).toEqual(photos)
      expect(rows.every((row) => row.length >= 1 && row.length <= 3)).toBe(true)
    }
  })

  it('changes size from row to row', () => {
    expect(sizes(4)).toEqual([3, 1])
    expect(sizes(5)).toEqual([3, 2])
    expect(sizes(7)).toEqual([3, 1, 3])
    expect(sizes(10)).toEqual([3, 1, 2, 1, 3])
  })

  it('never puts two single photos next to each other', () => {
    for (let count = 1; count <= 40; count++) {
      expect(sizes(count).join('')).not.toContain('11')
    }
  })
})
