import { describe, expect, it } from 'vitest'
import { ownRoomsFirst, roomsToInspect, spaceChoices } from './roomOffers.ts'

describe('rooms offered for a case', () => {
  it('puts the rooms of the case first, once each, then the common ones', () => {
    expect(ownRoomsFirst(['和室', '主臥', ' 主臥 ', '全室', '']).slice(0, 4)).toEqual(['和室', '主臥', '客廳', '餐廳'])
    expect(spaceChoices(['書房'], ['和室']).slice(0, 2)).toEqual(['和室', '書房'])
    expect(spaceChoices(['全室'], []).at(-1)).toBe('全室')
  })

  it('leaves the common rooms out on site once the case has three of its own', () => {
    expect(roomsToInspect(['客浴', '主臥', '客廳'])).toEqual(['客浴', '主臥', '客廳'])
    expect(roomsToInspect(['神明廳']).slice(0, 3)).toEqual(['神明廳', '客廳', '餐廳'])
  })
})
