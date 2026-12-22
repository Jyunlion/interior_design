import { afterEach, describe, expect, it, vi } from 'vitest'
import { isLogoType, shrinkLogo } from './logoResize.ts'

function stubDecoder(width: number, height: number) {
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width, height, close: vi.fn() })))
  const drawImage = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D)
  const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback, type?: string) => callback(new Blob(['x'], { type })))
  return { drawImage, toBlob }
}

const logo = (type: string) => new File(['logo'], 'logo', { type })

describe('logo shrinking', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('accepts PNG, JPEG and WebP but not SVG or HEIC', () => {
    expect(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'image/heic'].map((type) => isLogoType({ type }))).toEqual([true, true, true, false, false])
  })

  it.each([
    ['image/png', 'image/png'],
    ['image/webp', 'image/png'],
    ['image/jpeg', 'image/jpeg'],
  ])('resizes %s into %s so transparency is kept', async (from, to) => {
    const { drawImage, toBlob } = stubDecoder(2048, 512)
    const result = await shrinkLogo(logo(from))
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 512, 128)
    expect(toBlob).toHaveBeenCalledWith(expect.anything(), to, expect.anything())
    expect(result.type).toBe(to)
  })

  it('leaves a logo that already fits untouched', async () => {
    stubDecoder(400, 100)
    const original = logo('image/png')
    expect(await shrinkLogo(original)).toBe(original)
  })
})
