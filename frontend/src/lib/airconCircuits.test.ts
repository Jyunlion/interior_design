import { describe, expect, it } from 'vitest'
import { circuitGaps, circuitGapText, circuitsListed, circuitsNeeded, missingCircuits } from './airconCircuits.ts'

const outlet = (space: string, kind: string, purpose: string, quantity = 1) => ({ space, kind, purpose, quantity, note: '' })

describe('airconCircuits', () => {
  it('needs a circuit only for units with their own', () => {
    expect(circuitsNeeded([{ space: '主臥', quantity: 2, power: '220V 專用迴路' }, { space: '書房', quantity: 1, power: '跟別台共用室外機' }])).toEqual([{ space: '主臥', quantity: 2 }])
  })

  it('counts only the dedicated circuits written for air conditioning', () => {
    expect(circuitsListed([outlet('主臥', '專用迴路', '冷氣'), outlet('主臥', '雙插座', '冷氣'), outlet('廚房', '專用迴路', '烤箱')])).toEqual([{ space: '主臥', quantity: 1 }])
  })

  it('names the rooms where the two lists differ, and fills in only what is missing', () => {
    const gaps = circuitGaps([{ space: '客廳', quantity: 2 }, { space: '主臥', quantity: 1 }, { space: '書房', quantity: 1 }], [{ space: '客廳', quantity: 1 }, { space: '主臥', quantity: 1 }, { space: '次臥', quantity: 1 }])
    expect(gaps.map(circuitGapText)).toEqual(['客廳：冷氣要 2 迴，開關插座表寫 1 迴', '書房：冷氣要 1 迴，開關插座表沒有', '次臥：冷氣要 0 迴，開關插座表寫 1 迴'])
    expect(missingCircuits(gaps)).toEqual([
      { space: '客廳', kind: '專用迴路', quantity: 1, heightCm: 220, purpose: '冷氣', note: '' },
      { space: '書房', kind: '專用迴路', quantity: 1, heightCm: 220, purpose: '冷氣', note: '' },
    ])
  })
})
