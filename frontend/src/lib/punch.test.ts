import { describe, expect, it } from 'vitest'
import type { PunchItem } from '../api/types.ts'
import { openItemsByTrade, punchMessage } from './punch.ts'

function item(id: number, trade: string, location: string, description: string, status: PunchItem['status'] = 'open'): PunchItem {
  return { id, caseId: 1, trade, location, description, status, photoIds: [], createdAt: '', fixedAt: null }
}

describe('punch helpers', () => {
  it('groups only open items by trade, putting blank trades under 其他', () => {
    const groups = openItemsByTrade([
      item(1, '油漆', '主臥', '裂縫'),
      item(2, '木作', '客浴', '門關不緊'),
      item(3, '油漆', '客廳', '補漆', 'fixed'),
      item(4, ' ', '', '插座蓋歪'),
      item(5, '油漆', '走道', '色差'),
    ])
    expect(groups.map((g) => [g.trade, g.items.map((i) => i.id)])).toEqual([
      ['油漆', [1, 5]],
      ['木作', [2]],
      ['其他', [4]],
    ])
  })

  it('writes a numbered LINE message for the crew', () => {
    const [group] = openItemsByTrade([item(1, '油漆', '主臥', '天花板裂縫'), item(2, '油漆', '', '走道色差')])
    expect(punchMessage('王宅', '台北市信義區松仁路 100 號', group)).toBe(
      '師傅您好，「王宅」驗收有 2 項油漆要麻煩修改：\n1. 主臥：天花板裂縫\n2. 走道色差\n地址：台北市信義區松仁路 100 號\n照片我另外傳給您，改好再跟我說，謝謝！',
    )
  })
})
