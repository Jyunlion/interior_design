import { describe, expect, it } from 'vitest'
import type { DimensionLine } from '../api/types.ts'
import { drawnLines, imageBox } from './dimensionLines.ts'
import { lineText } from './dimensionText.ts'
import { changesFrom, movedLine, newLine, withChanges, withWaiting } from './photoDimensions.ts'
import { newQuickDraft } from './quickDrafts.ts'

const line = (id: string, patch: Partial<DimensionLine> = {}): DimensionLine => ({ id, fromX: 0.1, fromY: 0.5, toX: 0.9, toY: 0.5, lengthCm: 180, label: '窗寬', ...patch })

describe('changes to a photo that already has lines', () => {
  it('sends only what changed, what was added and what was removed', () => {
    const before = [line('a'), line('b'), line('c')]
    const changes = changesFrom(before, { space: '客廳', lines: [line('a'), line('b', { lengthCm: 90 }), line('d')] })
    expect(changes).toEqual({ space: '客廳', lines: [line('b', { lengthCm: 90 }), line('d')], removed: ['c'] })
    expect(withChanges(before, changes)).toEqual([line('a'), line('b', { lengthCm: 90 }), line('d')])
  })

  it('keeps a line without a usable number as unfilled instead of losing it', () => {
    expect(changesFrom([], { space: '', lines: [line('a', { lengthCm: 3.6 }), line('b', { lengthCm: 0 })] }).lines.map(({ lengthCm }) => lengthCm)).toEqual([0, 0])
    expect(lineText({ label: '樑下', lengthCm: 0 })).toBe('樑下 ？')
  })

  it('shows lines still waiting on the phone, on known photos and on photos not uploaded yet', () => {
    const draft = (value: Record<string, unknown>) => ({ ...newQuickDraft('measure', { id: 7, name: '王宅' }, '2026-12-25'), value })
    const shown = withWaiting({ photos: [{ photoId: 3, space: '客廳', lines: [line('a')], measurePhoto: true }], sentByOthers: [] }, [
      draft({ photoIds: [3], space: '客廳', lines: [line('b')], removed: ['a'], measurePhoto: true }),
      draft({ photoIds: [], space: '主臥', lines: [line('c')], removed: [], measurePhoto: true }),
    ])
    expect(shown.photos).toEqual([{ photoId: 3, space: '客廳', lines: [line('b')], measurePhoto: true }])
    expect(shown.waiting).toMatchObject([{ space: '主臥', lines: [line('c')] }])
  })
})

describe('placing lines', () => {
  it('keeps the shape of a line that is moved against the edge', () => {
    expect(movedLine(line('a'), { x: 0.5, y: 0 })).toMatchObject({ fromX: 0.2, toX: 1 })
  })

  it('stores ends inside the photo', () => {
    expect(newLine({ x: -0.2, y: 0.33333 }, { x: 1.4, y: 1 })).toMatchObject({ fromX: 0, fromY: 0.3333, toX: 1, toY: 1 })
  })

  it('follows the photo through letterboxing and cropping', () => {
    expect(imageBox({ width: 300, height: 300 }, { width: 400, height: 200 }, 'contain')).toEqual({ width: 300, height: 150, left: 0, top: 75 })
    expect(imageBox({ width: 300, height: 300 }, { width: 400, height: 200 }, 'cover')).toEqual({ width: 600, height: 300, left: -150, top: 0 })
  })

  it('shows only numbers on a thumbnail and leaves out the ones that would cover each other', () => {
    const frame = { width: 96, height: 96 }
    const drawn = drawnLines([line('a'), line('b', { fromX: 0.45, toX: 0.55, lengthCm: 90 })], { ...frame, left: 0, top: 0 }, frame)
    expect(drawn.map(({ tag }) => tag?.text)).toEqual(['180', undefined])
  })
})
