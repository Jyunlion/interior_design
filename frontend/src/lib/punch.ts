import type { PunchDispatch, PunchItem, PunchItemInput } from '../api/types.ts'
import { crewGreeting } from './greeting.ts'
import { defectsPlace } from './share.ts'
import { tradeKey } from './tradeKey.ts'

const photoOnlyDescription = '見照片'

export function describedPunch(input: PunchItemInput): PunchItemInput {
  return { ...input, description: input.description.trim() || photoOnlyDescription }
}

export type MissingPunchField = 'description' | 'location'

export function missingInPunch(input: PunchItemInput, photos: number): MissingPunchField | null {
  if (input.description.trim() !== '') {
    return null
  }
  if (photos === 0) {
    return 'description'
  }
  return input.location.trim() === '' && input.trade.trim() === '' ? 'location' : null
}

export type TradeGroup = { trade: string; tradeKey: string; items: PunchItem[] }

export function tradeWho({ trade, tradeKey }: TradeGroup): string {
  return tradeKey ? `${trade}師傅` : '沒填工種的缺失'
}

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

export function dispatchPlace({ kind }: Pick<PunchDispatch, 'kind'>): string {
  return kind === 'crew' ? defectsPlace : ''
}

function crewListMessage(opening: string, address: string, group: TradeGroup): string {
  const lines = [opening]
  group.items.forEach((item, index) => {
    lines.push(`${index + 1}. ${item.location ? `${item.location}：` : ''}${item.description}${item.recheck?.note ? `（複驗：${item.recheck.note}）` : ''}`)
  })
  if (address) {
    lines.push(`地址：${address}`)
  }
  lines.push('照片都在下面的連結裡，改好請在連結上按「改好了，回報」並拍照，謝謝！')
  return lines.join('\n')
}

export function punchMessage(caseName: string, address: string, group: TradeGroup, crewName = ''): string {
  return crewListMessage(`${crewGreeting(crewName, '師傅您好')}，「${caseName}」驗收有 ${group.items.length} 項${group.tradeKey}要麻煩修改：`, address, group)
}

export function recheckMessage(caseName: string, address: string, group: TradeGroup, crewName = ''): string {
  return crewListMessage(`${crewGreeting(crewName, '師傅您好')}，「${caseName}」複驗後還有 ${group.items.length} 項${group.tradeKey}要再麻煩您：`, address, group)
}

export function awaitingConfirmation(items: PunchItem[]): PunchItem[] {
  return items.filter((item) => item.status === 'open' && item.fixReport)
}
