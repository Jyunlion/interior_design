import type { Case, RepairRequest } from '../api/types.ts'
import { toCrew } from './myWords.ts'

export function repairCrewMessage(caseData: Pick<Case, 'name' | 'address'>, repair: Pick<RepairRequest, 'location' | 'description'>): string {
  const place = [caseData.name, caseData.address].filter(Boolean).join('・')
  const what = repair.location ? `${repair.location}：${repair.description}` : repair.description
  return toCrew('', `${place} 業主報修：\n${what}\n請問什麼時候方便過去看？`)
}
