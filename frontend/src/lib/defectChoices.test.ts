import { describe, expect, it } from 'vitest'
import { placeChoices } from './defectChoices.ts'

describe('places of a defect', () => {
  it('offers the spaces of the case once each', () => {
    expect(placeChoices(['客浴', '主臥', ' 主臥 ', '全室', '', '客廳'])).toEqual(['客浴', '主臥', '客廳'])
  })

  it('fills up with common rooms while the case has few', () => {
    expect(placeChoices(['神明廳']).slice(0, 3)).toEqual(['神明廳', '客廳', '餐廳'])
  })
})
