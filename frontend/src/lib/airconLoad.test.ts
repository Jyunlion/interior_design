import { describe, expect, it } from 'vitest'
import type { AirconInput } from '../api/types.ts'
import { coolingNote, coolingOf, loadBasis, loadOf, otherRooms, rangeText, readKilowatts, sizesToOffer, toggledRoom } from './airconLoad.ts'
import { blankAircon } from './aircons.ts'
import { cm2PerPing } from './measurements.ts'

const area = (space: string, pings: number, heightCm = 280) => ({ space, areaCm2: pings * cm2PerPing, heightCm })
const aircon = (space: string, change: Partial<AirconInput> = {}): AirconInput => ({ ...blankAircon(space), ...change })
const range = (areas: ReturnType<typeof area>[], ...units: AirconInput[]) => {
  const load = loadOf(areas, units)
  return load && rangeText(load)
}

describe('airconLoad', () => {
  it('gives a range from the area, wider and higher for every hot condition', () => {
    expect(range([area('主臥', 5)], aircon('主臥'))).toBe('2.6–3.2 kW')
    expect(range([area('主臥', 5)], aircon('主臥', { westSun: true }))).toBe('2.8–3.9 kW')
    expect(range([area('主臥', 5, 320)], aircon('主臥', { westSun: true, topFloor: true }))).toBe('3.4–5.2 kW')
    expect(range([area('主臥', 5, 300)], aircon('主臥'))).toBe('2.6–3.2 kW')
  })

  it('adds the rooms one unit cools together, and says which of them were not measured', () => {
    const load = loadOf([area('客廳', 6), area('餐廳', 4)], [aircon('客廳', { alsoCools: '餐廳、廚房' })])!
    expect(rangeText(load)).toBe('5.2–6.4 kW')
    expect(loadBasis(load)[0]).toBe('面積約 10.0 坪（客廳、餐廳），用丈量的長乘寬。廚房還沒量，沒算進去。')
    expect(range([area('餐廳', 4)], aircon('客廳', { alsoCools: '餐廳' }))).toBeNull()
  })

  it('explains itself as an estimate', () => {
    const basis = loadBasis(loadOf([area('主臥', 5)], [aircon('主臥', { westSun: true, topFloor: true })])!)
    expect(basis[1]).toBe('每坪抓 450–550 kcal/h。西曬、頂樓，每一項多抓 10–20%。')
    expect(basis.at(-1)).toContain('只是估的')
  })

  it('compares all units of a room with the range', () => {
    const verdictOf = (...units: AirconInput[]) => coolingOf([area('客廳', 10)], '客廳', units)?.verdict
    expect(verdictOf(aircon('客廳', { coolingW: 2800, quantity: 2 }))).toBe('fits')
    expect(verdictOf(aircon('客廳', { coolingW: 3600 }))).toBe('small')
    expect(verdictOf(aircon('客廳', { coolingW: 10000 }))).toBe('large')
    expect(verdictOf(aircon('客廳', { coolingW: 5000 }), aircon('客廳', { place: '窗邊' }))).toBe('open')
    expect(verdictOf(aircon('客廳', { kind: '業主想加' }))).toBeUndefined()
    expect(coolingNote(coolingOf([area('客廳', 10)], '客廳', [aircon('客廳', { coolingW: 3600 })])!)).toBe('估 5.2–6.4 kW，表上 3.6 kW')
  })

  it('offers the common sizes near the range and keeps the chosen one', () => {
    expect(sizesToOffer(loadOf([area('主臥', 5)], [aircon('主臥')]), 7100)).toEqual([2800, 3600, 7100])
    expect(sizesToOffer(null, null)).toEqual([2200, 2800, 3600, 4100, 5000, 6300])
  })

  it('reads kW, and helps someone who types kcal', () => {
    expect(readKilowatts('3.6')).toEqual({ coolingW: 3600, doubt: '' })
    expect(readKilowatts('２.８ kW').coolingW).toBe(2800)
    expect(readKilowatts('')).toEqual({ coolingW: null, doubt: '' })
    expect(readKilowatts('3100')).toEqual({ coolingW: null, doubt: '單位是 kW。3100 kcal/h 約 3.6 kW' })
    expect(readKilowatts('大台').doubt).toBe('請填 1 到 30 kW，還沒定就留空')
  })

  it('adds and removes rooms that are cooled together', () => {
    expect(toggledRoom('餐廳', '廚房')).toBe('餐廳、廚房')
    expect(toggledRoom('餐廳、廚房', '餐廳')).toBe('廚房')
    expect(otherRooms([area('客廳', 6), area('餐廳', 4)], '客廳', '玄關')).toEqual(['餐廳', '玄關'])
  })
})
