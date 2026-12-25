import { describe, expect, it } from 'vitest'
import type { PhotoSpot } from '../api/types.ts'
import { centreCrop, frameRatio, freeName, nameChoices, nearestPlace, pairStateOf, photoDay, spotsToShoot, waitingShots } from './photoSpots.ts'
import { newQuickDraft } from './quickDrafts.ts'

const spot = (id: number, ...days: string[]): PhotoSpot => ({ id, caseId: 1, name: `角度 ${id}`, photos: days.map((takenOn, index) => ({ id: id * 10 + index, takenOn })), pair: null })

const shotOf = (spotId: number, day: string, caseId = 1) => ({ ...newQuickDraft('spot', { id: caseId, name: '林宅' }, day), value: { spotId, name: '客廳', photoIds: [] } })

describe('spots still to shoot today', () => {
  it('leaves out what is stored or still waiting on the phone', () => {
    const spots = [spot(1, '2026-10-01', '2026-10-09'), spot(2, '2026-10-01'), spot(3), spot(4, '2026-10-01')]
    const drafts = [shotOf(2, '2026-10-09'), shotOf(4, '2026-10-08'), shotOf(3, '2026-10-09', 2)]
    expect(spotsToShoot(spots, waitingShots(drafts, 1), '2026-10-09').map(({ id }) => id)).toEqual([3, 4])
  })
})

describe('names', () => {
  it('number a space that already has an angle', () => {
    expect(freeName('客廳', ['客廳', '客廳 2'])).toBe('客廳 3')
    expect(nameChoices(['和室', '主臥'], ['主臥']).slice(0, 3)).toEqual(['和室', '主臥 2', '客廳'])
  })
})

describe('the before-after pair of a spot', () => {
  it('is up to date only while it holds the first and the last photo', () => {
    const paired = { ...spot(1, '2026-10-01', '2026-10-05', '2026-10-09'), pair: { id: 7, beforePhotoId: 10, afterPhotoId: 12 } }
    expect(pairStateOf(paired)).toBe('same')
    expect(pairStateOf({ ...paired, pair: { ...paired.pair, afterPhotoId: 11 } })).toBe('older')
    expect(pairStateOf({ ...paired, pair: null })).toBe('none')
  })
})

describe('framing', () => {
  it('cuts the middle of the camera picture to the shape of the first photo', () => {
    expect(centreCrop(1920, 1080, 3 / 4)).toEqual({ x: 555, y: 0, width: 810, height: 1080 })
    expect(centreCrop(1080, 1920, 3 / 4)).toEqual({ x: 0, y: 240, width: 1080, height: 1440 })
    expect(centreCrop(1200, 1600, 3 / 4)).toEqual({ x: 0, y: 0, width: 1200, height: 1600 })
  })

  it('keeps very long pictures usable and has a shape before the photo is known', () => {
    expect(frameRatio(400, 2000)).toBe(0.5)
    expect(frameRatio(4000, 1000)).toBe(2)
    expect(frameRatio(0, 0)).toBe(0.75)
  })
})

describe('time tape', () => {
  it('settles on a photo and says the year only when it is another one', () => {
    expect([nearestPlace(1.4, 3), nearestPlace(9, 3), nearestPlace(-1, 3)]).toEqual([1, 2, 0])
    expect(photoDay({ takenOn: '2026-10-09' }, '2026-12-01')).toBe('10/9（五）')
    expect(photoDay({ takenOn: '2025-10-09' }, '2026-12-01')).toBe('2025/10/9（四）')
  })
})
