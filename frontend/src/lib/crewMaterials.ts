import type { ShareCrewMaterial } from '../api/types.ts'
import { formatDay } from './schedule.ts'

export function crewMaterialStatus(material: Pick<ShareCrewMaterial, 'expectedOn' | 'arrivedOn'>): string {
  if (material.arrivedOn) {
    return `已到貨 ${formatDay(material.arrivedOn)}`
  }
  return material.expectedOn ? `預計 ${formatDay(material.expectedOn)}到貨` : '到貨日未定'
}
