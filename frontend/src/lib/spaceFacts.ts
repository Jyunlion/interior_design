import type { Measurement } from '../api/types.ts'
import { floorCm2, cm2PerPing, formatTenths, tenths } from './measurements.ts'

export function pingText(rooms: Measurement[]): string {
  const cm2 = rooms.reduce((sum, room) => sum + floorCm2(room), 0)
  return cm2 > 0 ? `${formatTenths(tenths(cm2 / cm2PerPing))} 坪` : ''
}

export function heightText(rooms: Measurement[]): string {
  const heights = [...new Set(rooms.map(({ heightCm }) => heightCm).filter((cm) => cm > 0))]
  return heights.length > 0 ? `高 ${heights.join('／')} cm` : ''
}

export function pingAndHeight(rooms: Measurement[]): string {
  return [pingText(rooms), heightText(rooms)].filter(Boolean).join('・')
}
