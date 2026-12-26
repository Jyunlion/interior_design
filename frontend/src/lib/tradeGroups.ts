export type TradeGroup<T extends { trade: string; amount: number }> = { trade: string; items: T[]; subtotal: number }

export function groupByTrade<T extends { trade: string; amount: number }>(items: T[]): TradeGroup<T>[] {
  const groups: TradeGroup<T>[] = []
  for (const item of items) {
    const trade = tradeKey(item.trade)
    let group = groups.find((g) => g.trade === trade)
    if (!group) {
      group = { trade, items: [], subtotal: 0 }
      groups.push(group)
    }
    group.items.push(item)
    group.subtotal += item.amount
  }
  return groups
}

export const noTrade = '其他'

export function tradeKey(trade: string): string {
  return trade.trim() || noTrade
}

export function listDetailText(detail: string): string {
  return `含：${detail.replace(/ (\d+(?:\.\d+)?) (cm|處|迴|盞|坪|尺)(?=、|（|$)/g, '\u00a0$1\u00a0$2')}`
}

const chineseNumerals = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十']

export function sectionNumber(index: number): string {
  const n = index + 1
  if (n <= 10) {
    return chineseNumerals[n - 1]
  }
  if (n < 20) {
    return `十${chineseNumerals[n - 11]}`
  }
  return n === 20 ? '二十' : String(n)
}

export function tradeHeading(trade: string): string {
  return trade.endsWith('工程') ? trade : `${trade}工程`
}
