import { distance, hexOf, oklabOf, type Oklab, type Rgb } from './colorMath.ts'

export type Pixels = Pick<ImageData, 'data' | 'width' | 'height'>

type Shade = { rgb: Rgb; lab: Oklab; count: number }

const sampledPixels = 6000
const shadeSize = 0.05
const smallestShare = 0.004
const accentBoost = 5
const clearlyDifferent = [0.11, 0.07, 0.045]

function shadesOf({ data, width, height }: Pixels): Shade[] {
  const step = Math.max(1, Math.floor((width * height) / sampledPixels))
  const sums = new Map<string, { sum: Rgb; count: number }>()
  for (let pixel = 0; pixel < width * height; pixel += step) {
    const at = pixel * 4
    if (data[at + 3] < 128) {
      continue
    }
    const rgb: Rgb = [data[at], data[at + 1], data[at + 2]]
    const key = oklabOf(rgb).map((part) => Math.round(part / shadeSize)).join()
    const { sum, count } = sums.get(key) ?? { sum: [0, 0, 0], count: 0 }
    sums.set(key, { sum: [sum[0] + rgb[0], sum[1] + rgb[1], sum[2] + rgb[2]], count: count + 1 })
  }
  return [...sums.values()].map(({ sum, count }) => {
    const rgb: Rgb = [sum[0] / count, sum[1] / count, sum[2] / count]
    return { rgb, lab: oklabOf(rgb), count }
  })
}

function weight({ lab, count }: Shade): number {
  return Math.sqrt(count) * (1 + accentBoost * Math.hypot(lab[1], lab[2]))
}

export function dominantColors(pixels: Pixels, limit = 6): string[] {
  const shades = shadesOf(pixels)
  const total = shades.reduce((sum, { count }) => sum + count, 0)
  const candidates = shades.filter(({ count }) => count / total >= smallestShare).toSorted((a, b) => weight(b) - weight(a))
  const picked: Shade[] = []
  for (const apart of clearlyDifferent) {
    for (const shade of candidates) {
      if (picked.length < limit && picked.every(({ lab }) => distance(lab, shade.lab) >= apart)) {
        picked.push(shade)
      }
    }
  }
  return picked.toSorted((a, b) => b.count - a.count).map(({ rgb }) => hexOf(rgb))
}

const touchedArea = 2

export function colorAt({ data, width, height }: Pixels, across: number, down: number): string {
  const centerX = Math.min(width - 1, Math.max(0, Math.floor(across * width)))
  const centerY = Math.min(height - 1, Math.max(0, Math.floor(down * height)))
  const sum: Rgb = [0, 0, 0]
  let count = 0
  for (let y = Math.max(0, centerY - touchedArea); y <= Math.min(height - 1, centerY + touchedArea); y++) {
    for (let x = Math.max(0, centerX - touchedArea); x <= Math.min(width - 1, centerX + touchedArea); x++) {
      const at = (y * width + x) * 4
      sum[0] += data[at]
      sum[1] += data[at + 1]
      sum[2] += data[at + 2]
      count += 1
    }
  }
  return hexOf([sum[0] / count, sum[1] / count, sum[2] / count])
}
