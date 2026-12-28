import type { MessageCase } from './myWords.ts'
import { toCaseClient } from './myWords.ts'

export function closingPackUrl(origin: string, token: string): string {
  return `${origin}/s/${token}/closing`
}

export function closingPackMessage(caseData: MessageCase, link: string): string {
  return toCaseClient(caseData, `「${caseData.name}」的結案資料整理好了：保固卡、保養須知、交屋點交、最終圖面與付款紀錄都在這一頁，可以列印或存成 PDF 留存，日後找得到：\n${link}`)
}
