import { describe, expect, it } from 'vitest'
import {
  blankMeasurement,
  measurementMetrics,
  metricsText,
  nextSpaceName,
  parseMeasurements,
  pickedUnit,
  quantityOptions,
  totalPingTenths,
} from './measurements.ts'

const living = { name: '客廳', lengthCm: 520, widthCm: 410, heightCm: 280, note: '' }

describe('measurementMetrics', () => {
  it('computes ping, m², perimeter in 台尺 and wall area to one decimal', () => {
    expect(measurementMetrics(living)).toEqual({ pingTenths: 64, areaTenths: 213, perimeterTenths: 614, wallTenths: 521, wallPingTenths: 158 })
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
    expect(quantityOptions(living, '坪')).toEqual([
      { kind: 'ping', label: '地坪', unit: '坪', quantityMilli: 6400 },
      { kind: 'wallPing', label: '牆面', unit: '坪', quantityMilli: 15800 },
    ])
    expect(quantityOptions({ ...living, heightCm: 0 }, '坪').map((o) => o.kind)).toEqual(['ping'])
    expect(quantityOptions(living, '尺').map((o) => o.kind)).toEqual(['perimeter'])
    expect(quantityOptions(living, 'm²').map((o) => o.kind)).toEqual(['area', 'wall'])
    expect(quantityOptions({ ...living, heightCm: 0 }, '式').map((o) => o.kind)).toEqual(['ping', 'perimeter', 'area'])
  })

  it('switches an unrelated unit to the picked one but keeps a matching spelling', () => {
    const [ping] = quantityOptions(living, '式')
    expect(pickedUnit('式', ping)).toBe('坪')
    expect(pickedUnit('m2', quantityOptions(living, 'm2')[0])).toBe('m2')
  })
})
