import type { Need, NeedInput, NeedLine, NeedPriority, NeedStatus } from '../api/types.ts'
import { clientGreeting, type MessageCase } from './clientMessages.ts'
import { spaceNames } from './measurements.ts'

export const wholeHome = '全室'
export const maxNeedText = 200
export const maxNeedSpace = 20
export const maxClientAdditions = 20

export const needPriorities: { key: NeedPriority; label: string }[] = [
  { key: 'must', label: '一定要' },
  { key: 'want', label: '想要' },
  { key: 'budget', label: '有預算再做' },
]

export const needStatuses: { key: NeedStatus; label: string }[] = [
  { key: 'open', label: '還沒處理' },
  { key: 'planned', label: '已排進設計' },
  { key: 'skipped', label: '這次不做' },
]

export function priorityLabel(priority: NeedPriority): string {
  return needPriorities.find(({ key }) => key === priority)?.label ?? ''
}

export function needsPath(caseId: number, from: 'proposals' | 'quotes' = 'proposals'): string {
  return `/cases/${caseId}/needs${from === 'quotes' ? '?from=quotes' : ''}`
}

type Placed = Pick<NeedLine, 'space' | 'text'>

export function needTitle({ space, text }: Placed): string {
  return `${space}：${text}`
}

export function foldNeed({ space, text }: Placed): string {
  return `${space}\n${text}`.replace(/[^\S\n]+/g, '').toLowerCase()
}

export function alreadyListed(listed: Placed[], input: Placed): boolean {
  return listed.some((need) => foldNeed(need) === foldNeed({ space: input.space.trim() || wholeHome, text: input.text }))
}

export function groupBySpace<T extends Placed>(lines: T[]): { space: string; lines: T[] }[] {
  const groups = new Map<string, T[]>()
  for (const line of lines) {
    groups.set(line.space, [...(groups.get(line.space) ?? []), line])
  }
  return [...groups].map(([space, grouped]) => ({ space, lines: grouped }))
}

export function spaceChoices(used: string[], rooms: string[] = []): string[] {
  return [...new Set([...used, ...rooms, ...spaceNames, wholeHome])]
}

export const blankNeed: NeedInput = { space: wholeHome, text: '', priority: 'want', sourceKey: '' }

export function unsettledMusts(needs: Need[]): Need[] {
  return needs.filter((need) => need.priority === 'must' && need.status === 'open')
}

export function needsProgressText(needs: Need[]): string {
  const musts = needs.filter((need) => need.priority === 'must')
  const open = unsettledMusts(needs).length
  const settled = needs.filter((need) => need.status !== 'open').length
  const mustText = musts.length === 0 ? '' : open > 0 ? `，「一定要」還有 ${open} 項沒處理` : '，「一定要」都處理了'
  return `共 ${needs.length} 項，處理了 ${settled} 項${mustText}`
}

export function needLineOf(need: Need): NeedLine {
  const { id, space, text, priority, clientNote, addedByClient, skipReason } = need
  return { id, space, text, priority, note: clientNote, addedByClient, skipReason }
}

function lineChanges(before: NeedLine, after: NeedLine): string[] {
  const changes: string[] = []
  if (before.text !== after.text) {
    changes.push(`「${needTitle(before)}」改成「${after.text}」`)
  }
  if (before.space !== after.space) {
    changes.push(`「${after.text}」從${before.space}移到${after.space}`)
  }
  if (before.priority !== after.priority) {
    changes.push(`「${needTitle(after)}」從「${priorityLabel(before.priority)}」改成「${priorityLabel(after.priority)}」`)
  }
  if (before.skipReason !== after.skipReason) {
    changes.push(after.skipReason ? `「${needTitle(after)}」這次不做：${after.skipReason}` : `「${needTitle(after)}」改成會做`)
  }
  return changes
}

export function needChanges(before: NeedLine[], after: NeedLine[]): string[] {
  const changed = after.flatMap((line) => {
    const previous = before.find(({ id }) => id === line.id)
    return previous ? lineChanges(previous, line) : [`新增「${needTitle(line)}」`]
  })
  const removed = before.filter(({ id }) => !after.some((line) => line.id === id)).map((line) => `拿掉「${needTitle(line)}」`)
  return [...changed, ...removed]
}

export function needsMessage(caseData: MessageCase, again: boolean): string {
  const greeting = `${clientGreeting(caseData)}，「${caseData.name}」`
  return again
    ? `${greeting}的需求清單有更新，改了哪裡都標在最上面，麻煩點連結再看一次並按確認：`
    : `${greeting}您說過的需求，我依空間整理成一張清單。麻煩點連結看有沒有漏掉或寫錯，可以直接補充，沒問題請按確認：`
}

export function needsReminderMessage(caseData: MessageCase, link: string): string {
  return `${clientGreeting(caseData)}，之前傳給您的需求清單，不知道您看過了嗎？設計和報價會照這份清單逐項核對，有漏掉的可以直接在連結上補充；沒問題的話麻煩按確認，謝謝！\n${link}`
}
