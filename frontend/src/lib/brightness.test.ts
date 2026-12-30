import { describe, expect, it } from 'vitest'
import type { LightInput, LightSpace } from '../api/types.ts'
import { brightnessBasis, brightnessMethod, brightnessOf, lightsIn, luxRangeOf, placeOnScale, spaceOf } from './brightness.ts'
import { blankLight } from './lights.ts'
import { lightPresetsFor } from './lightPresets.ts'
import { presetsFor } from './outletPresets.ts'
import { feedChanges, feedKind, wiringGap, wiringGaps } from './lightWiring.ts'

const light = (change: Partial<LightInput> = {}, space = '客廳'): LightInput => ({ ...blankLight(space), ...change })
const strip = (lengthCm: number | null) => light({ kind: '燈條', watts: 10, lengthCm })
const living = 200000

describe('brightnessOf', () => {
  it('judges by the usual range of the room, with a margin on both sides', () => {
    const of = (space: string, quantity: number) => brightnessOf(space, living, [light({ quantity })])
    expect(of('客廳', 10)).toMatchObject({ state: 'enough', lux: 200 })
    expect(of('客廳', 6)).toMatchObject({ state: 'enough', lux: 120 })
    expect(of('客廳', 5)).toMatchObject({ state: 'dim', lux: 100 })
    expect(of('客廳', 20)).toMatchObject({ state: 'bright', lux: 410 })
    expect(of('書房', 10)).toMatchObject({ state: 'dim' })
    expect(of('主臥', 10)).toMatchObject({ state: 'enough' })
  })

  it('counts strips by length and only a quarter of their light', () => {
    expect(brightnessOf('客廳', living, [strip(800)])).toMatchObject({ lux: 90, stripWatts: 80, directWatts: 0 })
  })

  it('gives no verdict without an area, or with a lamp whose watts or length are missing', () => {
    expect(brightnessOf('客廳', 0, [light()])).toEqual({ state: 'noArea' })
    expect(brightnessOf('客廳', living, [light(), light({ watts: null, purpose: '沙發旁' }), strip(null)])).toEqual({ state: 'noWatts', names: ['沙發旁', '燈條'] })
    expect(brightnessOf('客廳', living, [light({ kind: '業主想加' })])).toBeNull()
  })

  it('explains the estimate without claiming precision', () => {
    const found = brightnessOf('客廳', living, [light({ quantity: 10 }), strip(400)])
    expect(found && 'lux' in found && brightnessBasis('客廳', found)).toBe('客廳 6.0 坪，燈 90W、燈條 40W，約 11,700 流明，平均約 250 lux；客廳一般抓 150 到 300 lux。')
    expect(brightnessMethod.join('')).toContain('只是估個大概')
  })

  it('puts the judgement in its own third of the scale, nearer the edge it is close to', () => {
    const at = (quantity: number) => {
      const found = brightnessOf('客廳', living, [light({ quantity })])
      return found && 'lux' in found ? placeOnScale(found) : NaN
    }
    expect([1, 5, 6, 10, 18, 20, 99].map(at)).toEqual([6, 28, 33, 44, 65, 70, 100])
  })

  it('has a range for every kind of room', () => {
    expect(['客廳', '廚房', '書房', '主臥', '浴室', '玄關', '陽台', '小孩房', '儲藏室'].map((space) => luxRangeOf(space).join('-'))).toEqual(['150-300', '300-600', '400-750', '100-200', '150-300', '75-200', '50-150', '150-300', '100-300'])
  })
})

describe('wiring', () => {
  const place = (change: Partial<LightSpace> = {}): LightSpace => ({ name: '客廳', names: ['客廳'], areaCm2: living, outlets: 6, switch: true, ...change })
  const planned = [light({ quantity: 6 }), light({ kind: '軌道燈', quantity: 3 }), strip(300)]

  it('accepts one outlet per lamp or one per row, a track or strip being one', () => {
    expect(wiringGap(place({ outlets: 8 }), planned)).toBe('')
    expect(wiringGap(place({ outlets: 3 }), planned)).toBe('')
    expect(wiringGap(place({ outlets: 6 }), planned)).toBe('這張表有 3 組燈共 8 盞，開關插座表寫 6 處出線')
  })

  it('names what is missing on either list', () => {
    expect(wiringGap(place({ outlets: 0, switch: false }), planned)).toBe('這張表有 3 組燈共 8 盞，開關插座表沒有燈具出線，也沒有開關')
    expect(wiringGap(place({ outlets: 8, switch: false }), planned)).toBe('開關插座表沒有開關')
    expect(wiringGap(place({ outlets: 2 }), [])).toBe('開關插座表留了 2 處出線，這張表還沒排燈')
    expect(wiringGap(place({ outlets: 0, switch: false }), [light({ kind: '落地燈' })])).toBe('')
  })

  it('stays quiet until the outlet list has something, and reads other spellings of a room', () => {
    const spaces = [place({ names: ['客廳', '客 廳', '起居室'] })]
    const lights = [{ ...light({ quantity: 2 }, '起居室'), id: 1, clientNote: '', addedByClient: false, needsReview: false, createdAt: '' }]
    expect(wiringGaps({ spaces, lights, wiringListed: false })).toEqual([])
    expect(wiringGaps({ spaces, lights: [], wiringListed: true })).toEqual([])
    expect(wiringGaps({ spaces, lights, wiringListed: true })).toEqual([{ space: spaces[0], text: '這張表有 1 組燈共 2 盞，開關插座表寫 6 處出線', fix: { outlets: 2, switch: false, label: '開關插座表改成 2 處出線' } }])
    expect(spaceOf(spaces, '起居室')?.name).toBe('客廳')
    expect(lightsIn(spaces[0], lights)).toHaveLength(1)
  })

  it('offers usual lights and usual outlets that agree in every kind of room', () => {
    for (const space of ['客廳', '廚房', '餐廳', '主臥', '書房', '浴室', '玄關', '陽台']) {
      const outlets = presetsFor(space).filter(({ kind }) => kind === feedKind).reduce((sum, { quantity }) => sum + quantity, 0)
      for (const areaCm2 of [0, 40000, 200000]) {
        expect([space, wiringGap({ name: space, names: [space], areaCm2, outlets, switch: true }, lightPresetsFor(space, areaCm2, 3000))]).toEqual([space, ''])
      }
    }
  })

  it('changes the outlet rows to the wanted count without touching other rooms', () => {
    const row = (id: number, quantity: number, change = {}) => ({ id, space: '客廳', kind: feedKind, quantity, ...change })
    const rows = [row(1, 1), row(2, 3), row(3, 9, { space: '主臥' }), row(4, 5, { kind: '雙插' })]
    expect(feedChanges(rows, place(), 8)).toEqual([row(1, 5)])
    expect(feedChanges(rows, place(), 2)).toEqual([row(1, 2), row(2, 0)])
    expect(feedChanges(rows.slice(2), place(), 2)).toEqual([])
  })
})
