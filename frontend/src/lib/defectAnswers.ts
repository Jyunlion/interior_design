import type { DefectAcceptInput, DefectReport, PunchItem } from '../api/types.ts'
import { guessDefectTrade } from './defectWords.ts'

export type DefectEdit = Partial<Omit<DefectAcceptInput, 'id'>>

export const maxDeclineReply = 200

export const declineReasons = ['這是正常現象，不影響使用', '已經在缺失清單裡了', '材料本來的紋路或色差', '不在這次的工程範圍']

export function answerFor(report: DefectReport, edit: DefectEdit | undefined, items: PunchItem[], trades: string[]): DefectAcceptInput {
  return {
    id: report.id,
    location: edit?.location ?? report.location,
    description: edit?.description ?? report.description,
    trade: edit?.trade ?? guessDefectTrade([], report.description, items, trades),
  }
}
