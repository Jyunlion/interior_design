import { describe, expect, it } from 'vitest'
import {
  blankMeasurement,
  measurementDrafts,
  measurementMetrics,
  metricsText,
  newOpening,
  nextMeasurement,
  nextSpaceName,
  leftOutText,
  matchesSaved,
  skirtingCm,
  openingsProblem,
  parseMeasurements,
  pickedUnit,
  quantityOptions,
  sumFormula,
  sumMeasurements,
  totalPingTenths,
} from './measurements.ts'
import { measuredSizeText, nextStop } from './measureEntry.ts'

const living = { name: '客廳', lengthCm: 520, widthCm: 410, heightCm: 280, note: '' }

describe('measurementMetrics', () => {
  it('computes ping, m², perimeter in 台尺 and wall area to one decimal', () => {
    expect(measurementMetrics(living)).toEqual({ pingTenths: 64, areaTenths: 213, perimeterTenths: 614, wallTenths: 521, wallPingTenths: 158, openingTenths: 0, openingsExceedWall: false })
    expect(metricsText(measurementMetrics(living))).toBe('6.4 坪・21.3 m²・周長 61.4 尺・牆面 52.1 m²')
  })

  it('skips the wall area without a ceiling height', () => {
    const metrics = measurementMetrics({ lengthCm: 300, widthCm: 150, heightCm: 0 })
    expect(metrics.wallTenths).toBeNull()
    expect(metrics.wallPingTenths).toBeNull()
    expect(metricsText(metrics)).toBe('1.4 坪・4.5 m²・周長 29.7 尺')
  })

  it('totals floor area before rounding', () => {
    expect(totalPingTenths([living, { ...living, lengthCm: 300, widthCm: 150 }])).toBe(78)
  })
})

describe('parseMeasurements', () => {
  it('keeps integer centimetres, treats a blank height as 0 and drops empty rows', () => {
    const drafts = [
      { ...blankMeasurement(' 主臥 '), length: '420', width: '360', height: '', note: ' 含衣櫃 ' },
      blankMeasurement(),
    ]
    expect(parseMeasurements(drafts)).toEqual({ items: [{ name: '主臥', lengthCm: 420, widthCm: 360, heightCm: 0, note: '含衣櫃' }] })
  })

  it('points at the first invalid field', () => {
    const named = { ...blankMeasurement('廚房'), length: '300', width: '' }
    expect(parseMeasurements([named])).toMatchObject({ key: named.key, field: 'width', error: '「廚房」的寬請填 1 到 10000 的整數公分' })
    const decimal = { ...blankMeasurement('廚房'), length: '300.5', width: '200' }
    expect(parseMeasurements([decimal])).toMatchObject({ field: 'length' })
    const tall = { ...blankMeasurement('廚房'), length: '300', width: '200', height: '1001' }
    expect(parseMeasurements([tall])).toMatchObject({ field: 'height' })
    const unnamed = { ...blankMeasurement(), length: '300' }
    expect(parseMeasurements([unnamed])).toMatchObject({ field: 'name', error: '請填空間名稱' })
  })
})

describe('nextSpaceName', () => {
  it('numbers repeated rooms', () => {
    expect(nextSpaceName([], '次臥')).toBe('次臥')
    expect(nextSpaceName([{ name: '次臥' }, { name: '次臥 2' }], '次臥')).toBe('次臥 3')
  })
})

describe('quantityOptions', () => {
  it('matches the item unit and rounds quantities to one decimal', () => {
    expect(quantityOptions([living], '坪')).toEqual([
      { kind: 'ping', label: '地坪', unit: '坪', quantityMilli: 6400 },
      { kind: 'wallPing', label: '牆面', unit: '坪', quantityMilli: 15800 },
    ])
    expect(quantityOptions([{ ...living, heightCm: 0 }], '坪').map((o) => o.kind)).toEqual(['ping'])
    expect(quantityOptions([living], '尺').map((o) => o.kind)).toEqual(['perimeter'])
    expect(quantityOptions([living], 'm²').map((o) => o.kind)).toEqual(['area', 'wall'])
    expect(quantityOptions([{ ...living, heightCm: 0 }], '式').map((o) => o.kind)).toEqual(['ping', 'perimeter', 'area'])
  })

  it('switches an unrelated unit to the picked one but keeps a matching spelling', () => {
    const [ping] = quantityOptions([living], '式')
    expect(pickedUnit('式', ping)).toBe('坪')
    expect(pickedUnit('m2', quantityOptions([living], 'm2')[0])).toBe('m2')
  })
})

describe('openings', () => {
  const door = { kind: 'door', widthCm: 90, heightCm: 210, count: 1 } as const
  const windows = { kind: 'window', widthCm: 180, heightCm: 120, count: 2 } as const

  it('subtracts doors and windows from the wall only', () => {
    const metrics = measurementMetrics({ ...living, openings: [door, windows] })
    expect(metrics).toEqual({ pingTenths: 64, areaTenths: 213, perimeterTenths: 614, wallTenths: 459, wallPingTenths: 139, openingTenths: 62, openingsExceedWall: false })
    expect(metricsText(metrics)).toBe('6.4 坪・21.3 m²・周長 61.4 尺・牆面 45.9 m²（已扣門窗 6.2）')
  })

  it('never goes below zero and says so', () => {
    const covered = { ...living, openings: [{ ...windows, count: 99 }] }
    expect(measurementMetrics(covered).wallTenths).toBe(0)
    expect(openingsProblem(covered)).toBe('門窗加起來比牆面大，請檢查尺寸')
    expect(sumMeasurements([covered, living], 'wall').tenths).toBe(521)
    expect(openingsProblem({ ...living, heightCm: 0, openings: [door] })).toBe('填了天花高才會算牆面、扣門窗')
    expect(openingsProblem(living)).toBe('')
  })

  it('round-trips through the form and drops untouched rows', () => {
    const [draft] = measurementDrafts([{ ...living, openings: [door, windows] }])
    const withBlank = { ...draft, openings: [...draft.openings, newOpening([], 'window')] }
    expect(parseMeasurements([withBlank])).toEqual({ items: [{ ...living, openings: [door, windows] }] })
    expect(parseMeasurements(measurementDrafts([living]))).toEqual({ items: [living] })
  })

  it('points at a half-filled opening', () => {
    const draft = { ...blankMeasurement('客廳'), length: '520', width: '410', openings: [{ ...newOpening([], 'window'), width: '180' }] }
    const tooTall = { ...draft, openings: [{ ...draft.openings[0], height: '1200' }] }
    expect(parseMeasurements([tooTall])).toEqual({ error: '「客廳」的窗高請填 1 到 1000 的整數公分', key: draft.openings[0].key, field: 'height' })
    const none = { ...draft, openings: [{ ...draft.openings[0], height: '120', count: '0' }] }
    expect(parseMeasurements([none])).toMatchObject({ error: '「客廳」的窗數量請填 1 到 99 的整數', field: 'count' })
  })

  it('starts a door at the usual size and repeats the last size of the same kind', () => {
    expect(newOpening([], 'door')).toMatchObject({ width: '90', height: '210', count: '1' })
    expect(newOpening([], 'window')).toMatchObject({ width: '', height: '' })
    const drafts = measurementDrafts([{ ...living, openings: [windows, door] }])
    expect(newOpening(drafts, 'window')).toMatchObject({ kind: 'window', width: '180', height: '120', count: '1' })
  })
})

describe('sumMeasurements', () => {
  const small = { name: '儲藏室', lengthCm: 220, widthCm: 170, heightCm: 0, note: '' }

  it('adds raw sizes before rounding and explains the difference', () => {
    const sum = sumMeasurements([small, { ...small, name: '更衣室' }, { ...small, name: '玄關' }], 'ping')
    expect(sum.parts.map((part) => part.tenths)).toEqual([11, 11, 11])
    expect(sum.tenths).toBe(34)
    expect(sumFormula(sum, '坪')).toBe('儲藏室：1.1＋更衣室：1.1＋玄關：1.1＝3.4 坪（先加總再取到小數一位）')
    expect(sumFormula(sumMeasurements([living], 'ping'), '坪')).toBe('客廳：6.4 坪')
  })

  it('names rooms it cannot use for a wall', () => {
    const sum = sumMeasurements([living, small], 'wall')
    expect(sum).toEqual({ tenths: 521, parts: [{ name: '客廳', tenths: 521 }], withoutHeight: ['儲藏室'], undeducted: [] })
    expect(leftOutText(sum)).toBe('儲藏室沒填天花高，沒算進去')
  })
})

describe('nextMeasurement', () => {
  const typed = (name: string, height: string) => ({ ...blankMeasurement(name), height })

  it('takes the nearest height that was filled in and names where it came from', () => {
    expect(nextMeasurement([typed('客廳', '285'), typed('陽台', '')], '主臥')).toMatchObject({ height: '285', heightFrom: '客廳' })
    expect(nextMeasurement([typed('', '260')], '主臥')).toMatchObject({ height: '260', heightFrom: '上一個空間' })
    expect(nextMeasurement([typed('客廳', '約 285')], '主臥').height).toBe('')
  })

  it('does not count a carried height as something the designer filled in', () => {
    const living = { ...blankMeasurement('客廳'), length: '500', width: '400', height: '285' }
    expect(parseMeasurements([living, nextMeasurement([living], '')])).toMatchObject({ items: [{ name: '客廳' }] })
  })
})

describe('entering several spaces in a row', () => {
  const [first, second] = measurementDrafts([living, { ...living, name: '主臥' }])

  it('goes through the sizes and then to the next space', () => {
    expect(nextStop([first, second], first.key, { key: first.key, field: 'length' })).toEqual({ key: first.key, field: 'width' })
    expect(nextStop([first, second], first.key, { key: first.key, field: 'height' })).toEqual({ key: second.key, field: 'length' })
    expect(nextStop([first, second], second.key, { key: second.key, field: 'note' })).toBeNull()
  })

  it('starts at the first empty size and asks for a missing name first', () => {
    expect(nextStop([{ ...first, width: '' }], first.key, null)).toEqual({ key: first.key, field: 'width' })
    expect(nextStop([first, { ...second, name: '' }], first.key, { key: first.key, field: 'height' })).toEqual({ key: second.key, field: 'name' })
  })

  it('goes through the openings before leaving the space', () => {
    const door = newOpening([first], 'door')
    const window = newOpening([{ ...first, openings: [door] }], 'window')
    const withOpenings = { ...first, openings: [door, window] }
    expect(nextStop([withOpenings, second], first.key, { key: door.key, field: 'count' })).toEqual({ key: window.key, field: 'width' })
    expect(nextStop([withOpenings, second], first.key, { key: window.key, field: 'count' })).toEqual({ key: second.key, field: 'length' })
  })

  it('sums up a space on one line and says what is missing', () => {
    expect(measuredSizeText(first)).toBe('520 × 410 × 280 cm')
    expect(measuredSizeText({ ...first, height: '' })).toBe('520 × 410 cm・沒量天花高')
    expect(measuredSizeText({ ...first, width: '' })).toBe('還沒填完')
  })
})

describe('an opening measured halfway', () => {
  const room = { name: '客廳', lengthCm: 520, widthCm: 410, heightCm: 280, note: '' }
  const wide = { kind: 'window' as const, widthCm: 180, heightCm: 0, count: 1 }
  const door = { kind: 'door' as const, widthCm: 90, heightCm: 0, count: 1 }

  it('is saved, comes back with an empty field and takes nothing off the wall or the skirting', () => {
    const half = { ...room, openings: [wide, door] }
    const drafts = measurementDrafts([half])
    expect(drafts[0].openings).toMatchObject([{ width: '180', height: '' }, { width: '90', height: '' }])
    expect(parseMeasurements(drafts)).toEqual({ items: [half] })
    expect(matchesSaved(drafts, [half])).toBe(true)
    expect(measurementMetrics(half)).toEqual(measurementMetrics(room))
    expect(skirtingCm(half)).toBe(skirtingCm(room))
    expect(measuredSizeText(drafts[0])).toBe('520 × 410 × 280 cm・門 1、窗 1・窗還缺高度、門還缺高度')
  })

  it('is named wherever the wall is counted, and only there', () => {
    const half = { ...room, openings: [wide] }
    expect(leftOutText(sumMeasurements([half], 'wallPing'))).toBe('客廳的窗還缺高度，還沒扣')
    expect(leftOutText(sumMeasurements([half], 'ping'))).toBe('')
  })
})
