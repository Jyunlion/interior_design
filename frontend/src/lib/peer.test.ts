import { describe, expect, it } from 'vitest'
import type { CaseDocument, LineItemView } from '../api/types.ts'
import { itemsCost, latestDocuments, peerShareMessage } from './peer.ts'

function item(quantityMilli: number, unitPrice: number, unitCost?: number): LineItemView {
  return { trade: '木作', name: '系統櫃', unit: '式', quantityMilli, unitPrice, brandModel: '', note: '', unitCost, amount: (quantityMilli * unitPrice) / 1000 }
}

describe('itemsCost', () => {
  it('sums known costs and counts items without a cost', () => {
    expect(itemsCost([item(2000, 5000, 3000), item(1500, 1000, 600), item(1000, 800), item(1000, 900, 0)])).toEqual({ cost: 6900, uncosted: 2 })
  })
})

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
