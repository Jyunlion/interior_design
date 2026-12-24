import { expect, it } from 'vitest'
import { colorsOfPhotos, namedColors } from './photoColors.ts'

it('names the main colours of the photos, each name once', () => {
  const [wood, wall] = [[150, 100, 60, 255], [240, 236, 228, 255]]
  const colors = namedColors({ data: new Uint8ClampedArray([...Array(60).fill(wall).flat(), ...Array(40).fill(wood).flat()]), width: 10, height: 10 })
  expect(colors.length).toBeGreaterThanOrEqual(2)
  expect(colors.every(({ name, hex }) => name && /^#[0-9a-f]{6}$/.test(hex))).toBe(true)
  expect(new Set(colors.map(({ name }) => name)).size).toBe(colors.length)
})

it('goes on without colours when the photos cannot be read', async () => {
  expect(await colorsOfPhotos(['/missing'])).toEqual([])
})
