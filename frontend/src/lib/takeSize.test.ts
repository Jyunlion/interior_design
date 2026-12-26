import { describe, expect, it } from 'vitest'
import { blankMeasurement, type MeasurementDraft } from './measurements.ts'
import { fillBlanks, filledText, fillRoom, isTaken, takeSize } from './takeSize.ts'

const room = (patch: Partial<MeasurementDraft> = {}): MeasurementDraft => ({ ...blankMeasurement(), name: '客廳', ...patch })
const window = (width: string, height: string) => ({ key: `${width}x${height}`, kind: 'window' as const, width, height, count: '1' })

describe('taking a drawn size into the room measurement', () => {
  it('fills an empty side at once', () => {
    const taken = takeSize([room()], '客廳', { label: '長', lengthCm: 520 })
    expect(taken).toMatchObject({ kind: 'taken', drafts: [{ name: '客廳', length: '520', width: '' }] })
  })

  it('says so when the room already has the same size', () => {
    expect(takeSize([room({ width: '410' })], '客廳', { label: '寬', lengthCm: 410 })).toEqual({ kind: 'same' })
  })

  it('never replaces a different size without asking', () => {
    const drafts = [room({ length: '500' })]
    const taken = takeSize(drafts, '客廳', { label: '長', lengthCm: 520 })
    expect(taken).toMatchObject({ kind: 'ask', text: '客廳的長現在是 500 公分，照片上是 520', choices: [{ label: '改成 520', drafts: [{ length: '520' }] }], keep: '保留 500' })
    expect(drafts[0].length).toBe('500')
  })

  it('treats a ceiling height borrowed from another room as empty', () => {
    const taken = takeSize([room({ height: '280', heightFrom: '主臥' })], '客廳', { label: '天花高', lengthCm: 265 })
    expect(taken).toMatchObject({ kind: 'taken', drafts: [{ height: '265', heightFrom: undefined }] })
  })

  it('refuses a ceiling height the measurement cannot hold', () => {
    expect(takeSize([room()], '客廳', { label: '天花高', lengthCm: 1100 })).toEqual({ kind: 'refused', text: '天花高最多 1000 公分' })
  })

  it('adds the first window, then fills its missing side', () => {
    const first = takeSize([room()], '客廳', { label: '窗寬', lengthCm: 180 })
    const drafts = first.kind === 'taken' ? first.drafts : []
    expect(drafts[0].openings).toMatchObject([{ kind: 'window', width: '180', height: '', count: '1' }])
    const second = takeSize(drafts, '客廳', { label: '窗高', lengthCm: 120 })
    expect(second).toMatchObject({ kind: 'taken', drafts: [{ openings: [{ width: '180', height: '120' }] }] })
  })

  it('asks whether a different window is another one or a correction', () => {
    const taken = takeSize([room({ openings: [window('180', '120')] })], '客廳', { label: '窗寬', lengthCm: 90 })
    expect(taken.kind === 'ask' && taken.choices.map(({ label }) => label)).toEqual(['另外加一扇窗', '窗 180×120 改成 窗 90×120'])
    expect(taken.kind === 'ask' && taken.choices[0].drafts[0].openings).toMatchObject([{ width: '180' }, { width: '90', height: '' }])
  })

  it('starts the room when it has no measurement yet', () => {
    const taken = takeSize([room()], '主臥', { label: '寬', lengthCm: 360 })
    expect(taken).toMatchObject({ kind: 'taken', drafts: [{ name: '客廳' }, { name: '主臥', width: '360' }] })
  })

  it('knows which lines were taken', () => {
    const drafts = [room({ length: '520', openings: [window('180', '')] })]
    expect(isTaken(drafts, '客廳', { label: '長', lengthCm: 520 })).toBe(true)
    expect(isTaken(drafts, '客廳', { label: '窗寬', lengthCm: 180 })).toBe(true)
    expect(isTaken(drafts, '客廳', { label: '窗高', lengthCm: 180 })).toBe(false)
    expect(isTaken(drafts, '客廳', { label: '樑下', lengthCm: 520 })).toBe(false)
  })
})

describe('taking everything drawn on a photo when it is finished', () => {
  const wall = [
    { label: '長', lengthCm: 385 },
    { label: '窗寬', lengthCm: 180 },
    { label: '窗高', lengthCm: 120 },
  ]

  it('fills every empty size at once', () => {
    const { drafts, filled, question } = fillRoom([room()], '客廳', wall)
    expect(question).toBeNull()
    expect(filled).toEqual(wall)
    expect(drafts).toMatchObject([{ length: '385', openings: [{ width: '180', height: '120' }] }])
    expect(filledText([{ space: '客廳', lines: filled }])).toBe('客廳 長 385、窗寬 180、窗高 120')
  })

  it('stops at the first size that differs and knows what is left', () => {
    const { drafts, filled, question } = fillRoom([room({ width: '400' })], '客廳', [wall[0], { label: '寬', lengthCm: 410 }, wall[1]])
    expect(filled).toEqual([wall[0]])
    expect(drafts[0].width).toBe('400')
    expect(question).toMatchObject({ keep: '保留 400', rest: [wall[1]] })
  })

  it('offers only sizes that are still empty in the measurement', () => {
    const { drafts, rooms } = fillBlanks([room({ width: '400' })], [
      { space: '客廳', lines: [wall[0], { label: '寬', lengthCm: 410 }, { label: '樑下', lengthCm: 230 }, { label: '天花高', lengthCm: 0 }] },
      { space: '', lines: [{ label: '寬', lengthCm: 300 }] },
    ])
    expect(rooms).toEqual([{ space: '客廳', lines: [wall[0]] }])
    expect(drafts).toMatchObject([{ length: '385', width: '400', height: '' }])
  })
})
