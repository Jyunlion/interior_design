import type { ProposalColor } from '../api/types.ts'
import { suggestedColorName } from './colorNames.ts'
import { dominantColors, type Pixels } from './dominantColors.ts'

const sampledPhotos = 4
const tileEdge = 160
const longestWaitMs = 5000

export const suggestedColors = 4

export function namedColors(pixels: Pixels, limit = suggestedColors): ProposalColor[] {
  return dominantColors(pixels, limit).reduce<ProposalColor[]>((colors, hex) => [...colors, { hex, name: suggestedColorName(hex, colors.map(({ name }) => name)) }], [])
}

async function tiledPixels(urls: string[]): Promise<Pixels | null> {
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!pen || typeof createImageBitmap !== 'function') {
    return null
  }
  pen.canvas.width = tileEdge * urls.length
  pen.canvas.height = tileEdge
  const photos = await Promise.all(urls.map(async (url) => createImageBitmap(await (await fetch(url)).blob())))
  photos.forEach((photo, index) => {
    pen.drawImage(photo, index * tileEdge, 0, tileEdge, tileEdge)
    photo.close()
  })
  return pen.getImageData(0, 0, pen.canvas.width, tileEdge)
}

export async function colorsOfPhotos(urls: string[]): Promise<ProposalColor[]> {
  const tooSlow = new Promise<null>((resolve) => setTimeout(() => resolve(null), longestWaitMs))
  try {
    const pixels = await Promise.race([tiledPixels(urls.slice(0, sampledPhotos)), tooSlow])
    return pixels ? namedColors(pixels) : []
  } catch {
    return []
  }
}
