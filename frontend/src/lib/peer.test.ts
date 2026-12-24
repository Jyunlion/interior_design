import { describe, expect, it } from 'vitest'
import type { CaseDocument } from '../api/types.ts'
import { latestDocuments, peerShareMessage } from './peer.ts'

describe('latestDocuments', () => {
  it('keeps only the latest version of each document', () => {
    const documents = [{ id: 1, latest: false }, { id: 2, latest: true }] as CaseDocument[]
    expect(latestDocuments(documents).map((document) => document.id)).toEqual([2])
  })
})

describe('peerShareMessage', () => {
  it('warns that the link carries costs', () => {
    expect(peerShareMessage('林宅', 'https://x/s/t')).toBe('林宅 的案件資料（唯讀，含報價成本與收支），請勿轉傳給業主：\nhttps://x/s/t')
  })
})
