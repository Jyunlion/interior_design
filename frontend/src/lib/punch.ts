import type { PunchItem } from '../api/types.ts'

export type TradeGroup = { trade: string; items: PunchItem[] }

export function openItemsByTrade(items: PunchItem[]): TradeGroup[] {
  const groups = new Map<string, PunchItem[]>()
  for (const item of items) {
    if (item.status !== 'open') {
      continue
    }
    const trade = item.trade.trim() || '其他'
    groups.set(trade, [...(groups.get(trade) ?? []), item])
  }
  return [...groups.entries()].map(([trade, grouped]) => ({ trade, items: grouped }))
}

export function punchMessage(caseName: string, address: string, group: TradeGroup): string {
  const lines = [`師傅您好，「${caseName}」驗收有 ${group.items.length} 項${group.trade === '其他' ? '' : group.trade}要麻煩修改：`]
  group.items.forEach((item, index) => {
    lines.push(`${index + 1}. ${item.location ? `${item.location}：` : ''}${item.description}`)
  })
  if (address) {
    lines.push(`地址：${address}`)
  }
  lines.push('照片我另外傳給您，改好再跟我說，謝謝！')
  return lines.join('\n')
}
