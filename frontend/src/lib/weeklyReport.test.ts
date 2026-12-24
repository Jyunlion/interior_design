import { describe, expect, it } from 'vitest'
import type { ClientTodo, WeeklyReport } from '../api/types.ts'
import { moneyLine, weeklyMessage } from './weeklyReport.ts'

const today = '2026-12-10'

const report: WeeklyReport = {
  id: 1,
  weekNo: 6,
  from: '2026-12-04',
  to: today,
  words: '家的顏色慢慢出來了',
  done: '浴室磁磚貼好\n放樣（在現場畫出隔間）',
  progress: '整體約完成 40%',
  coming: '12/14（一） 木作進場',
  asks: '選材料：3 項待選',
  photos: [{ photoId: 5, takenOn: today }],
}

const url = 'https://example.com/s/abc'

const payment: ClientTodo = { kind: 'payment', title: '第二期款', amount: 120000, dueOn: '2026-12-15', overdue: false }

describe('weeklyMessage', () => {
  it('sends the same words as the story, with the money reminder only here', () => {
    expect(weeklyMessage({ name: '王宅', clientName: '王先生' }, report, [payment, { kind: 'selections', title: '選材', count: 3, overdue: false }], url, today)).toBe(
      [
        '王先生您好，「王宅」第 6 週（12/4～12/10）的進度：',
        '家的顏色慢慢出來了',
        '整體約完成 40%',
        '',
        '這週：',
        '・浴室磁磚貼好',
        '・放樣（在現場畫出隔間）',
        '',
        '接下來：',
        '・12/14（一） 木作進場',
        '',
        '待您處理（2 項）：',
        '・選材料：3 項待選',
        '・第二期款 NT$ 120,000，請於 12/15（二）前付款',
        '',
        `照片和完整進度：${url}`,
        '',
        '有問題隨時跟我說，謝謝！',
      ].join('\n'),
    )
  })

  it('counts what is really left, not the line that says how many more there are', () => {
    const asks = ['選材料：3 項待選', '確認需求清單：需求清單', '還有 13 項，進度頁都有列'].join('\n')
    const text = weeklyMessage({ name: '王宅', clientName: '' }, { ...report, asks }, [payment], url, today)
    expect(text).toContain('待您處理（16 項）：\n・選材料：3 項待選\n・確認需求清單：需求清單\n・第二期款 NT$ 120,000，請於 12/15（二）前付款\n另外 13 項，進度頁都有列\n')
    expect(text).not.toContain('・還有')
  })

  it('leaves out what is empty', () => {
    const quiet = { ...report, weekNo: undefined, progress: '', coming: '', asks: '', photos: [] }
    const text = weeklyMessage({ name: '王宅', clientName: '' }, quiet, [], url, today)
    expect(text).toContain('您好，「王宅」本週（12/4～12/10）的進度：')
    expect(text).toContain(`完整進度：${url}`)
    expect(text).not.toMatch(/接下來|待您處理|照片/)
  })
})

describe('moneyLine', () => {
  it('tells what is overdue and what was reported', () => {
    expect(moneyLine({ ...payment, overdue: true })).toBe('・第二期款 NT$ 120,000（付款期限 12/15（二）已過）')
    expect(moneyLine({ ...payment, transferReported: true, reportedAmount: 100000 })).toContain('尚差 NT$ 20,000（已回報匯款 NT$ 100,000 等待確認），請於 12/15（二）前付款')
    expect(moneyLine({ ...payment, transferReported: true, reportedAmount: 120000 })).not.toContain('尚差')
    expect(moneyLine({ kind: 'settlement', title: '結算單', amount: 5000, overdue: false })).toBe('・結算單 NT$ 5,000，請確認')
  })
})
