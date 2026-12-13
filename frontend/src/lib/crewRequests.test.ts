import { describe, expect, it } from 'vitest'
import type { CrewRequest } from '../api/types.ts'
import { composeItem, crewRequestReply, lineSentLabel, neededChoices, neededLabel, openCount, requestSummary } from './crewRequests.ts'

const request: CrewRequest = {
  id: 1,
  caseId: 2,
  crewAssignmentId: 3,
  trade: '水電',
  crewName: '阿明',
  item: '材料不夠：PVC 管',
  quantity: '20 支',
  neededOn: '2026-12-15',
  requester: '阿明',
  status: 'open',
  reply: '',
  createdAt: '2026-12-13T02:00:00Z',
  handledAt: null,
  photoIds: [],
}

describe('crewRequests', () => {
  it('composes the item from a quick pick and free text', () => {
    expect(composeItem('', '  PVC   管 ')).toBe('PVC 管')
    expect(composeItem('需要先清場', '')).toBe('需要先清場')
    expect(composeItem('需要業主確認', '馬桶型號')).toBe('需要業主確認：馬桶型號')
  })

  it('offers today, tomorrow and the day after', () => {
    expect(neededChoices('2026-12-31').map((choice) => choice.date)).toEqual(['2026-12-31', '2027-01-01', '2027-01-02'])
  })

  it('labels quantity, needed-by date and open count', () => {
    expect(requestSummary(request)).toBe('材料不夠：PVC 管（20 支）')
    expect(requestSummary({ item: '需要先清場', quantity: '' })).toBe('需要先清場')
    expect(neededLabel('2026-12-15')).toBe('12/15（二） 前要')
    expect(neededLabel('')).toBe('')
    expect(openCount([request, { ...request, status: 'handled' }])).toBe(1)
  })

  it('writes a LINE reply that greets the crew as 師傅', () => {
    expect(crewRequestReply(request)).toBe('阿明師傅您好，您要的「材料不夠：PVC 管（20 支）」我收到了，處理好再跟您說。進度可以看連結：')
    expect(crewRequestReply({ ...request, status: 'handled', reply: '明天早上送到' })).toBe(
      '阿明師傅您好，您要的「材料不夠：PVC 管（20 支）」：明天早上送到。有問題再跟我說，謝謝！連結裡也看得到：',
    )
    expect(crewRequestReply({ ...request, status: 'handled', crewName: '大興水電行' })).toContain('大興水電行您好，')
    expect(crewRequestReply({ ...request, status: 'handled', crewName: '' })).toContain('阿明師傅您好，您要的「材料不夠：PVC 管（20 支）」已經處理好了。')
  })
})

describe('lineSentLabel', () => {
  it('shows the Taipei day of the LINE send, or nothing before one', () => {
    expect(lineSentLabel(null)).toBe('')
    expect(lineSentLabel(undefined)).toBe('')
    expect(lineSentLabel('2026-12-13T16:30:00Z')).toBe('✓ 已傳 LINE 12/14')
  })
})
