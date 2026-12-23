import { describe, expect, it } from 'vitest'
import type { ClientItemSpec } from '../api/types.ts'
import { answeredByClient, asksVoltage, dimensionsText, gapsText, measureHint, readSide, sizeDraft, specText, toSpec } from './itemSizes.ts'

const blank: ClientItemSpec = { plan: '', brandModel: '', widthMm: 0, depthMm: 0, heightMm: 0, voltage: '' }

describe('reading one side of an appliance', () => {
  it.each([
    ['68.5', 685],
    ['１８０', 1800],
    ['180 公分', 1800],
    ['180cm', 1800],
    ['', 0],
  ])('reads %j without a question', (typed, mm) => {
    expect(readSide('冰箱', 'height', typed || '')).toEqual({ mm })
  })

  it.each([
    ['冰箱', 'height', '1800', 180],
    ['冰箱', 'width', '685', 68.5],
    ['雙門冰箱', 'height', '1.8', 180],
    ['電視', 'depth', '80', 8],
    ['床（主臥）', 'depth', '1880', 188],
    ['飲水機', 'width', '450', 45],
  ] as const)('asks whether %s %s %s is %d cm', (name, side, typed, suggestion) => {
    const reading = readSide(name, side, typed)
    expect(reading.suggestion).toBe(suggestion)
    expect(reading.doubt).toBe(`是不是 ${suggestion} 公分？`)
  })

  it('never saves what cannot be a size, and only asks again about an odd one', () => {
    expect(readSide('冰箱', 'height', '約 180')).toMatchObject({ mm: 0, unusable: true })
    expect(readSide('冰箱', 'height', '1800').unusable).toBe(true)
    expect(readSide('冰箱', 'height', '230')).toMatchObject({ mm: 2300, unusable: false, doubt: '高 230 公分比常見的大很多，請再看一次' })
  })

  it('does not take a bedside cabinet for a bed', () => {
    expect(readSide('床頭櫃', 'depth', '40')).toEqual({ mm: 400 })
    expect([asksVoltage('床'), asksVoltage('床頭櫃'), asksVoltage('冰箱')]).toEqual([false, true, true])
  })
})

it('writes one line per item and names only what is missing', () => {
  const spec: ClientItemSpec = { plan: 'keep', brandModel: '國際牌', widthMm: 685, depthMm: 700, heightMm: 1800, voltage: '110' }
  expect(specText(spec)).toBe('68.5×70×180 cm・110V・沿用舊的・國際牌')
  expect(dimensionsText({ ...blank, heightMm: 1800 })).toBe('高 180 cm')
  expect(toSpec('冰箱', sizeDraft(spec))).toEqual(spec)
  expect(gapsText(['plan', 'width', 'depth', 'height'], blank)).toBe('還缺尺寸、沿用或新買')
  expect(gapsText(['height'], spec)).toBe('還缺高')
  expect(gapsText(['plan'], { plan: 'undecided' })).toBe('還沒決定買不買')
  expect(gapsText([], spec)).toBe('')
})

it('says what to measure when the height is not obvious', () => {
  expect(measureHint('床（主臥）')).toContain('床架加床墊')
  expect(measureHint('電視')).toContain('不是螢幕吋數')
  expect(measureHint('飲水機')).toBe('')
})

it('takes undecided as an answer from the client while the designer still sees the gap', () => {
  const size = { ...blank, plan: 'undecided' as const, gaps: ['plan' as const, 'height' as const] }
  expect(answeredByClient({ size })).toBe(true)
  expect(answeredByClient({ size: { ...size, plan: 'keep' } })).toBe(false)
  expect(answeredByClient({ size: { ...blank, plan: 'keep', gaps: [] } })).toBe(true)
  expect(gapsText(size.gaps, size)).toBe('還缺高，還沒決定買不買')
})
