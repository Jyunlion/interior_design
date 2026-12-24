import { beforeEach, describe, expect, it } from 'vitest'
import { addedText, clearLocalInspirations, emptyInspirationBatch, handOverChosenPhotos, loadLocalInspirations, saveLocalInspirations, takeChosenPhotos } from './inspirationBatch.ts'

describe('inspiration batch', () => {
  beforeEach(() => localStorage.clear())

  it('tells how many were new and how many were already kept', () => {
    expect(addedText({ added: 5, duplicate: 0 })).toBe('✓ 已加 5 張')
    expect(addedText({ added: 5, duplicate: 2 })).toBe('✓ 已加 5 張，另外 2 張本來就有')
    expect(addedText({ added: 0, duplicate: 2 })).toBe('這 2 張圖庫裡本來就有')
  })

  it('restores an unsaved batch until the server drops its uploads', () => {
    const savedAt = new Date('2026-12-01T00:00:00Z')
    saveLocalInspirations({ ...emptyInspirationBatch, photoIds: [3], room: 'living' }, savedAt)
    expect(loadLocalInspirations(savedAt.getTime() + 1000)).toMatchObject({ photoIds: [3], room: 'living' })
    expect(loadLocalInspirations(savedAt.getTime() + 7 * 24 * 60 * 60 * 1000)).toBeNull()
    clearLocalInspirations()
    expect(loadLocalInspirations(savedAt.getTime())).toBeNull()
  })

  it('keeps no draft for tags alone', () => {
    saveLocalInspirations({ ...emptyInspirationBatch, room: 'living' })
    expect(loadLocalInspirations()).toBeNull()
  })

  it('hands the chosen files over once', () => {
    const file = new File(['x'], 'a.jpg')
    handOverChosenPhotos([file])
    expect(takeChosenPhotos()).toEqual([file])
    expect(takeChosenPhotos()).toEqual([])
  })
})
