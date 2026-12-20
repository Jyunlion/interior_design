import type { PunchItem } from '../api/types.ts'
import { crewGreeting } from './greeting.ts'
import { tradeKey } from './tradeKey.ts'

export type TradeGroup = { trade: string; tradeKey: string; items: PunchItem[] }

export function openItemsByTrade(items: PunchItem[]): TradeGroup[] {
  const groups = new Map<string, TradeGroup>()
  for (const item of items) {
    if (item.status !== 'open' || item.fixReport) {
      continue
    }
    const key = tradeKey(item.trade)
    const group = groups.get(key)
    if (group) {
      group.items.push(item)
    } else {
      const trade = item.trade.trim()
      groups.set(key, { trade: trade || '其他', tradeKey: trade, items: [item] })
    }
  }
  return [...groups.values()]
}

export function punchMessage(caseName: string, address: string, group: TradeGroup, crewName = ''): string {
  const lines = [`${crewGreeting(crewName, '師傅您好')}，「${caseName}」驗收有 ${group.items.length} 項${group.tradeKey}要麻煩修改：`]
  group.items.forEach((item, index) => {
    lines.push(`${index + 1}. ${item.location ? `${item.location}：` : ''}${item.description}`)
  })
  if (address) {
    lines.push(`地址：${address}`)
  }
  lines.push('照片都在下面的連結裡，改好請在連結上按「已改善」並拍照回報，謝謝！')
  return lines.join('\n')
}

export function awaitingConfirmation(items: PunchItem[]): PunchItem[] {
  return items.filter((item) => item.status === 'open' && item.fixReport)
}
