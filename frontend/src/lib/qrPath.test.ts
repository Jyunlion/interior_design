import jsQR from 'jsqr'
import { describe, expect, it } from 'vitest'
import { qrPath } from './qrPath.ts'

const dot = 6

function scanned(text: string): string | undefined {
  const { size, path } = qrPath(text)
  const width = size * dot
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255)
  for (const [, left, top, length] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let y = Number(top) * dot; y < (Number(top) + 1) * dot; y++) {
      for (let x = Number(left) * dot; x < (Number(left) + Number(length)) * dot; x++) {
        pixels.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3)
      }
    }
  }
  return jsQR(pixels, width, width)?.data
}

describe('qrPath', () => {
  it.each(['https://design.example/s/abc', `https://interior-design-dev-1234567890.us-central1.run.app/s/${'Zk9_-'.repeat(9)}?v=123456`])('draws a code that scans back to %s', (url) => {
    expect(scanned(url)).toBe(url)
  })
})
