import { afterEach, describe, expect, it, vi } from 'vitest'
import { printWithPhotos } from './printWithPhotos.ts'

describe('printWithPhotos', () => {
  const print = vi.fn()

  afterEach(() => {
    vi.unstubAllGlobals()
    print.mockReset()
    document.body.innerHTML = ''
  })

  it('prints at once when nothing is loading', () => {
    vi.stubGlobal('print', print)
    void printWithPhotos()
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('loads photos further down before printing', async () => {
    vi.stubGlobal('print', print)
    const photo = document.createElement('img')
    Object.defineProperty(photo, 'complete', { value: false })
    document.body.append(photo)
    const printed = printWithPhotos()
    expect(photo.loading).toBe('eager')
    expect(print).not.toHaveBeenCalled()
    photo.dispatchEvent(new Event('load'))
    await printed
    expect(print).toHaveBeenCalledTimes(1)
  })
})
