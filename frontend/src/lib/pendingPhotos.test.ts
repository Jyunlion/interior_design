import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearPendingPhotos, deletePendingPhoto, loadPendingPhotos, movePendingPhotos, pendingPhotoLimits, savePendingPhoto } from './pendingPhotos.ts'

const day = 24 * 60 * 60 * 1000
const now = Date.parse('2026-12-11T00:00:00Z')

function photo(name: string, bytes = 3) {
  return new File(['x'.repeat(bytes)], name, { type: 'image/jpeg' })
}

describe('pending photo storage', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps photos per form until deleted or cleared', async () => {
    const first = await savePendingPhoto('siteLog:3', 'a.jpg', photo('a.jpg'), now)
    const second = await savePendingPhoto('siteLog:3', 'b.jpg', photo('b.jpg', 5), now)
    await savePendingPhoto('siteLog:4', 'c.jpg', photo('c.jpg'), now)

    const loaded = await loadPendingPhotos('siteLog:3', now)
    expect(loaded.map((p) => p.name)).toEqual(['a.jpg', 'b.jpg'])
    expect(loaded[1].file.size).toBe(5)
    expect(loaded[1].file.type).toBe('image/jpeg')
    expect(await loaded[0].file.text()).toBe('xxx')

    await deletePendingPhoto(first ?? 0)
    expect((await loadPendingPhotos('siteLog:3', now)).map((p) => p.id)).toEqual([second])

    await clearPendingPhotos('siteLog:3')
    expect(await loadPendingPhotos('siteLog:3', now)).toEqual([])
    expect(await loadPendingPhotos('siteLog:4', now)).toHaveLength(1)
  })

  it('moves the photos of one form to another without touching the rest', async () => {
    await savePendingPhoto('siteLog:3', 'a.jpg', photo('a.jpg'), now)
    await savePendingPhoto('siteLog:4', 'c.jpg', photo('c.jpg'), now)

    expect(await movePendingPhotos('siteLog:3', 'quick:1')).toBe(1)

    expect(await loadPendingPhotos('siteLog:3', now)).toEqual([])
    expect((await loadPendingPhotos('quick:1', now)).map(({ name }) => name)).toEqual(['a.jpg'])
    expect(await loadPendingPhotos('siteLog:4', now)).toHaveLength(1)
  })

  it('drops photos older than seven days', async () => {
    await savePendingPhoto('siteLog:3', 'old.jpg', photo('old.jpg'), now - 8 * day)
    await savePendingPhoto('siteLog:3', 'new.jpg', photo('new.jpg'), now - 6 * day)
    expect((await loadPendingPhotos('siteLog:3', now)).map((p) => p.name)).toEqual(['new.jpg'])
  })

  it('refuses to keep more than the photo count cap', async () => {
    for (let i = 0; i < pendingPhotoLimits.count; i++) {
      expect(await savePendingPhoto('siteLog:3', `${i}.jpg`, photo(`${i}.jpg`, 1), now)).not.toBeNull()
    }
    expect(await savePendingPhoto('siteLog:3', 'extra.jpg', photo('extra.jpg', 1), now)).toBeNull()
    expect(await loadPendingPhotos('siteLog:3', now)).toHaveLength(pendingPhotoLimits.count)
  })

  it('refuses a photo that would pass the size cap', async () => {
    const limits = { ...pendingPhotoLimits }
    pendingPhotoLimits.bytes = 8
    try {
      expect(await savePendingPhoto('siteLog:3', 'a.jpg', photo('a.jpg', 6), now)).not.toBeNull()
      expect(await savePendingPhoto('siteLog:3', 'b.jpg', photo('b.jpg', 3), now)).toBeNull()
      expect(await savePendingPhoto('siteLog:3', 'c.jpg', photo('c.jpg', 2), now)).not.toBeNull()
    } finally {
      Object.assign(pendingPhotoLimits, limits)
    }
  })

  it('does nothing when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined)
    expect(await savePendingPhoto('siteLog:3', 'a.jpg', photo('a.jpg'), now)).toBeNull()
    expect(await loadPendingPhotos('siteLog:3', now)).toEqual([])
    await clearPendingPhotos('siteLog:3')
  })
})
