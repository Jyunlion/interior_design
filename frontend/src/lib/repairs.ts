import type { Case, RepairRequest } from '../api/types.ts'
import { toCrew } from './myWords.ts'

export function repairCrewMessage(caseData: Pick<Case, 'name' | 'address'>, repair: Pick<RepairRequest, 'location' | 'description'>): string {
  const place = [caseData.name, caseData.address].filter(Boolean).join('・')
  const what = repair.description ? [repair.location, repair.description].filter(Boolean).join('：') : `${repair.location}，照片另外傳給您`
  return toCrew('', `${place} 業主報修：\n${what}\n請問什麼時候方便過去看？`)
}
