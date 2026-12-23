import type { CrewAssignment, MissingPhotoItem } from '../api/types.ts'
import { crewGreeting } from './greeting.ts'

export type MissingPhotosCrew = Pick<CrewAssignment, 'id' | 'caseId' | 'caseName' | 'trade' | 'crewName'>

export function missingPhotosText(trade: string, items: MissingPhotoItem[]): string {
  return `${trade}還有 ${items.length} 項沒拍照：${items.map((item) => item.name).join('、')}`
}

export function missingPhotosReasonText(items: MissingPhotoItem[]): string {
  const answers = [...new Set(items.map((item) => item.answer).filter(Boolean))]
  return answers.length > 0 ? `師傅說：${answers.join('、')}` : ''
}

export function retakePhotosMessage(crew: MissingPhotosCrew, items: MissingPhotoItem[], link: string): string {
  const greeting = crewGreeting(crew.crewName, '師傅您好')
  return `${greeting}，「${crew.caseName}」${missingPhotosText(crew.trade, items)}。\n蓋上去之前麻煩補拍，在連結裡逐項按「拍照」就好：${link}\n拍不到的話跟我說一聲，謝謝！`
}
