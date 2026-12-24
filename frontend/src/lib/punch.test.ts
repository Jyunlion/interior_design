import { describe, expect, it } from 'vitest'
import type { PunchItem } from '../api/types.ts'
import { awaitingConfirmation, openItemsByTrade, punchMessage } from './punch.ts'

function item(id: number, trade: string, location: string, description: string, status: PunchItem['status'] = 'open'): PunchItem {
  return { id, caseId: 1, trade, location, description, status, photoIds: [], createdAt: '', fixedAt: null }
}

const report = { by: '阿明', note: '', at: '2026-12-10T02:00:00Z', photoIds: [] }

describe('punch helpers', () => {
  it('groups open items the crew still has to fix by trade, putting blank trades under 其他', () => {
    const groups = openItemsByTrade([
      item(1, '油漆', '主臥', '裂縫'),
      item(2, '木作', '客浴', '門關不緊'),
      item(3, '油漆', '客廳', '補漆', 'fixed'),
      item(4, ' ', '', '插座蓋歪'),
      item(5, '油漆', '走道', '色差'),
      { ...item(6, '木作', '玄關', '鞋櫃門歪'), fixReport: report },
    ])
    expect(groups.map((g) => [g.trade, g.tradeKey, g.items.map((i) => i.id)])).toEqual([
      ['油漆', '油漆', [1, 5]],
      ['木作', '木作', [2]],
      ['其他', '', [4]],
    ])
  })

  it('puts the same trade written differently in one group', () => {
    const groups = openItemsByTrade([item(1, '水電', '客廳', '插座蓋歪'), item(2, '電工', '主臥', '燈不亮'), item(3, '水電工程', '廚房', '漏水')])
    expect(groups.map((g) => [g.trade, g.tradeKey, g.items.map((i) => i.id)])).toEqual([
      ['水電', '水電', [1, 3]],
      ['電工', '電工', [2]],
    ])
  })

  it('greets the crew by name and points to the link', () => {
    const [group] = openItemsByTrade([item(1, '油漆', '主臥', '天花板裂縫'), item(2, '油漆', '', '走道色差')])
    expect(punchMessage('王宅', '台北市信義區松仁路 100 號', group, '阿明')).toBe(
      '阿明師傅您好，「王宅」驗收有 2 項油漆要麻煩修改：\n1. 主臥：天花板裂縫\n2. 走道色差\n地址：台北市信義區松仁路 100 號\n照片都在下面的連結裡，改好請在連結上按「改好了，回報」並拍照，謝謝！',
    )
  })

  it('falls back to a plain greeting without a crew name or trade', () => {
    const [group] = openItemsByTrade([item(1, '', '', '插座蓋歪')])
    expect(punchMessage('王宅', '', group).split('\n')[0]).toBe('師傅您好，「王宅」驗收有 1 項要麻煩修改：')
  })

  it('lists items the crew reported fixed but the designer has not confirmed', () => {
    const waiting = { ...item(2, '油漆', '', '色差'), fixReport: report }
    expect(awaitingConfirmation([item(1, '油漆', '', '裂縫'), waiting, { ...item(3, '油漆', '', '補漆', 'fixed'), fixReport: report }])).toEqual([waiting])
  })
})
