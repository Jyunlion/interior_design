import type { DefectAcceptInput, DefectReport, PunchItem } from '../api/types.ts'
import { guessDefectTrade } from './defectWords.ts'
import type { MessageCase } from './myWords.ts'
import { toCaseClient } from './myWords.ts'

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

const placed = ({ location, description }: DefectReport) => [location, description].filter(Boolean).join('：')

export function defectAnswersMessage(of: MessageCase, answered: DefectReport[], waiting: number): string {
  const taken = answered.filter(({ status }) => status === 'accepted')
  const declined = answered.filter(({ status }) => status === 'declined')
  return toCaseClient(of, [
    `您在「${of.name}」圈的 ${answered.length} 處我看過了。`,
    ...(taken.length > 0 ? ['', `會請師傅處理（${taken.length} 處）：`, ...taken.map((report) => `・${placed(report)}`)] : []),
    ...(declined.length > 0 ? ['', `這 ${declined.length} 處先跟您說明：`, ...declined.map((report) => `・${placed(report)}\n　${report.reply}`)] : []),
    ...(waiting > 0 ? ['', `另外 ${waiting} 處看過再回您。`] : []),
    '',
    '處理進度在這裡看，有問題都可以跟我說，謝謝！',
  ].join('\n'))
}
