import { describe, expect, it } from 'vitest'
import type { CrewPinChange, PlanPin } from '../api/types.ts'
import { changedDots, dotsNear, dotsOf, pinsMatchPicture } from './sheetPins.ts'
import { placeInside, sameShape } from './sheetView.ts'

const pin = (id: number, x: number): PlanPin => ({ id, number: id, kind: 'outlet', itemId: id, x, y: 0.5 })
const changed = (pinId: number, change: CrewPinChange['change']): CrewPinChange => ({ change, pinId, kind: 'outlet', space: '', title: '', groupId: 1, documentId: 1, drawing: '' })

describe('sheet pins', () => {
  it('shows a move at both places, and only the place that belongs to the version on screen', () => {
    const earlier = { known: true, items: [], marks: [pin(1, 0.1), pin(2, 0.2), pin(4, 0.4)], changes: [changed(1, 'moved'), changed(3, 'added'), changed(2, 'removed'), changed(4, 'relinked')] }
    const now = [pin(1, 0.6), pin(3, 0.3), pin(4, 0.4)]
    const keys = (view: 'old' | 'split' | 'new') => changedDots(earlier, now, view).map(({ key, x }) => `${key} ${x}`)
    expect(keys('split')).toEqual(['1-before 0.1', '1-after 0.6', '3-after 0.3', '2-before 0.2', '4-after 0.4'])
    expect(keys('old')).toEqual(['1-before 0.1', '2-before 0.2', '4-before 0.4'])
    expect(keys('new')).toEqual(['1-after 0.6', '3-after 0.3', '4-after 0.4'])
  })

  it('finds the nearest pin and the ones crowded around it', () => {
    const dots = dotsOf([pin(1, 0.1), pin(2, 0.11), pin(3, 0.5)], [])
    const onStage = ({ x, y }: { x: number; y: number }) => ({ x: x * 400, y: y * 400 })
    expect(dotsNear(dots, { x: 46, y: 200 }, onStage, 24, 16).map(({ pinId }) => pinId)).toEqual([2, 1])
    expect(dotsNear(dots, { x: 120, y: 200 }, onStage, 24, 16)).toEqual([])
    expect(dotsOf([pin(1, 0.1)], ['outlet'])).toEqual([])
  })

  it('places an old pin where its page sits inside a page of another shape', () => {
    expect(sameShape({ width: 1600, height: 1200 }, { width: 801, height: 600 })).toBe(true)
    expect(sameShape({ width: 1600, height: 1200 }, { width: 1600, height: 1100 })).toBe(false)
    expect(placeInside({ x: 0, y: 1 }, { width: 100, height: 100 }, { width: 200, height: 100 })).toEqual({ x: 0.25, y: 1 })
  })

  it('keeps pins off the other pages of a PDF', () => {
    expect(pinsMatchPicture(true, 1, {})).toBe(true)
    expect(pinsMatchPicture(true, 2, { page: 1 })).toBe(false)
    expect(pinsMatchPicture(false, 1, { page: 0 })).toBe(true)
  })
})
