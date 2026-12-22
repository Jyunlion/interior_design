import { describe, expect, it } from 'vitest'
import type { DrawingReviewItem } from '../api/types.ts'
import { groupReviewItems, reviewClientMessage, reviewCrewMessage } from './drawingReviews.ts'

const item = (id: number, audience: DrawingReviewItem['audience'], area: string, title: string): DrawingReviewItem => ({ id, todoId: null, audience, kind: 'confirm', area, title, reason: '' })

describe('drawing review text', () => {
  it('groups by audience and skips empty groups', () => {
    const groups = groupReviewItems([item(1, 'self', '玄關', '加鞋櫃'), item(2, 'client', '主臥', '需要扶手嗎？')])
    expect(groups.map((group) => [group.label, group.items.length])).toEqual([
      ['問業主', 1],
      ['自己檢查', 1],
    ])
  })

  it('writes numbered LINE questions and names the area only when the question does not', () => {
    const caseData = { name: '林宅', clientName: '林太太' }
    expect(reviewClientMessage(caseData, [item(1, 'client', '主臥', '需要扶手嗎？'), item(2, 'client', '廚房', '廚房要放洗碗機嗎？')])).toMatch(/「林宅」的圖面有幾件事想跟您確認：\n1\. 主臥：需要扶手嗎？\n2\. 廚房要放洗碗機嗎？$/)
    expect(reviewCrewMessage(caseData, [item(3, 'crew', '', '冷氣排水走哪裡？')])).toContain('1. 冷氣排水走哪裡？')
  })
})
