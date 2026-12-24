import type { CaseDocument } from '../api/types.ts'

export function latestDocuments(documents: CaseDocument[]): CaseDocument[] {
  return documents.filter((document) => document.latest)
}

export function peerShareMessage(caseName: string, url: string): string {
  return `${caseName} 的案件資料（唯讀，含報價成本與收支），請勿轉傳給業主：\n${url}`
}
