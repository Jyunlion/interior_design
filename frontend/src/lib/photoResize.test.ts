import { afterEach, describe, expect, it, vi } from 'vitest'
import { fitWithin, isResizableType, shrinkPhoto } from './photoResize.ts'

function stubDecoder(width: number, height: number, encodedBytes: number) {
  const close = vi.fn()
  const decode = vi.fn(async () => ({ width, height, close }))
  vi.stubGlobal('createImageBitmap', decode)
  const drawImage = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D)
  const toBlob = vi
    .spyOn(HTMLCanvasElement.prototype, 'toBlob')
    .mockImplementation(function (this: HTMLCanvasElement, callback: BlobCallback) {
      callback(new Blob([new Uint8Array(encodedBytes)], { type: 'image/jpeg' }))
    })
  return { decode, close, drawImage, toBlob }
}

function photo(bytes: number, name = 'IMG_0001.HEIC', type = 'image/heic'): File {
  return new File([new Uint8Array(bytes)], name, { type })
}

describe('photo shrinking', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('scales the longest edge down to the limit and keeps the ratio', () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 2400, height: 1800 })
    expect(fitWithin(3024, 4032)).toEqual({ width: 1800, height: 2400 })
    expect(fitWithin(1600, 1200)).toEqual({ width: 1600, height: 1200 })
  })

  it('only considers photo formats the browser may decode', () => {
    expect(isResizableType({ type: 'image/jpeg' })).toBe(true)
    expect(isResizableType({ type: 'image/heic' })).toBe(true)
    expect(isResizableType({ type: 'image/gif' })).toBe(false)
  })

  it('returns the original file when it cannot be shrunk', async () => {
    const small = new File(['x'], 'a.jpg', { type: 'image/jpeg' })
    expect(await shrinkPhoto(small)).toBe(small)
  })

  it('resizes a 50 MP photo that is small in bytes', async () => {
    const { decode, close, drawImage } = stubDecoder(8160, 6120, 600_000)
    const original = photo(900_000)
    const result = await shrinkPhoto(original)
    expect(decode).toHaveBeenCalledWith(original, { imageOrientation: 'from-image' })
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 2400, 1800)
    expect(result).not.toBe(original)
    expect(result.name).toBe('IMG_0001.jpg')
    expect(result.type).toBe('image/jpeg')
    expect(close).toHaveBeenCalled()
  })

  it('uses the resized photo even when it is not smaller in bytes', async () => {
    stubDecoder(6120, 8160, 950_000)
    const original = photo(900_000, 'tall.jpg', 'image/jpeg')
    const result = await shrinkPhoto(original)
    expect(result).not.toBe(original)
    expect(result.size).toBe(950_000)
  })

  it('keeps a small photo that already fits untouched', async () => {
    const { drawImage, close } = stubDecoder(1600, 1200, 100_000)
    const original = photo(400_000, 'small.jpg', 'image/jpeg')
    expect(await shrinkPhoto(original)).toBe(original)
    expect(drawImage).not.toHaveBeenCalled()
    expect(close).toHaveBeenCalled()
  })

  it('re-encodes a heavy photo that fits but never upscales it', async () => {
    const { drawImage } = stubDecoder(2000, 1500, 700_000)
    const original = photo(3_000_000, 'heavy.png', 'image/png')
    const result = await shrinkPhoto(original)
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 2000, 1500)
    expect(result.size).toBe(700_000)
  })

  it('keeps a heavy photo when re-encoding does not save bytes', async () => {
    stubDecoder(2000, 1500, 3_500_000)
    const original = photo(3_000_000, 'heavy.jpg', 'image/jpeg')
    expect(await shrinkPhoto(original)).toBe(original)
  })

  it('keeps the original when the browser cannot decode it', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => Promise.reject(new Error('unsupported'))))
    const original = photo(900_000)
    expect(await shrinkPhoto(original)).toBe(original)
  })
})
