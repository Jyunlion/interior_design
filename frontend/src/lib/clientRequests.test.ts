import { describe, expect, it } from 'vitest'
import type { ClientRequest } from '../api/types.ts'
import { clientRequestLabel, clientRequestOutcome, convertedRequestMessage, declineReplyMessage, originRequest } from './clientRequests.ts'

const request: ClientRequest = {
  id: 3,
  caseId: 7,
  location: '主臥',
  description: '床頭兩側各加一組插座',
  requester: '王太太',
  status: 'converted',
  reply: '',
  changeOrderId: 12,
  createdAt: '2026-12-10T02:00:00Z',
  resolvedAt: null,
  photoIds: [],
}

describe('clientRequests', () => {
  it('labels a request by location, else by a shortened description', () => {
    expect(clientRequestLabel(request)).toBe('主臥')
    expect(clientRequestLabel({ location: '', description: '玄關鞋櫃\n想改成到頂' })).toBe('玄關鞋櫃 想改成到頂')
    expect(clientRequestLabel({ location: '', description: '一二三四五六七八九十一二三四五六七八九十多' })).toBe('一二三四五六七八九十一二三四五六七八九十…')
  })

  it('writes the decline reply for LINE', () => {
    expect(declineReplyMessage('王太太', { ...request, reply: '樑下高度不夠' })).toBe('王太太您好，您提的「主臥」：樑下高度不夠\n進度連結裡也看得到：')
    expect(declineReplyMessage('', { ...request, reply: '不做' })).toMatch(/^您好，/)
  })

  it('answers a question asked before signing on the link it came from', () => {
    const question = { location: '', description: '可以分四期付嗎？', reply: '可以', sourceKind: 'design_agreement' as const }
    expect(declineReplyMessage('王太太', { ...question, sourceToken: 'tok' })).toBe('王太太您好，您問設計委託單的「可以分四期付嗎？」：可以\n設計委託單連結裡也看得到：')
    expect(declineReplyMessage('王太太', question)).toContain('進度連結裡也看得到')
  })

  it('points the client to the change order made from the request', () => {
    expect(convertedRequestMessage('王太太', request, { number: 2, total: 3000, replyBy: '' })).toBe(
      '王太太您好，您提的「主臥」已整理成變更單 #2，追加 NT$ 3,000，請看連結簽認：',
    )
    expect(convertedRequestMessage('王太太', request, { number: 2, total: 3000, replyBy: '2026-12-14' }, '2026-12-14')).toContain('請於 12/14（一）前看連結簽認：')
    expect(convertedRequestMessage('王太太', request, { number: 2, total: 3000, replyBy: '2026-12-14' }, '2026-12-15')).toContain('請儘快看連結簽認：')
    expect(convertedRequestMessage('王太太', request, { number: 3, total: -2000, replyBy: '' })).toContain('變更單 #3，減少 NT$ 2,000，')
  })

  it('derives the outcome from the change order status', () => {
    expect(clientRequestOutcome(undefined)).toBe('drafting')
    expect(clientRequestOutcome({ status: 'draft' })).toBe('drafting')
    expect(clientRequestOutcome({ status: 'sent' })).toBe('awaiting')
    expect(clientRequestOutcome({ status: 'approved' })).toBe('approved')
    expect(clientRequestOutcome({ status: 'rejected' })).toBe('rejected')
  })

  it('finds the request a change order came from', () => {
    expect(originRequest([request], 12)).toBe(request)
    expect(originRequest([request], 13)).toBeUndefined()
    expect(originRequest([{ ...request, status: 'declined' }], 12)).toBeUndefined()
  })
})
