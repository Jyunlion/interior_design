import type { Need, NeedInput, NeedLine, NeedPriority, NeedStatus } from '../api/types.ts'
import { foldText, listChanges, listPath, wholeHome } from './clientList.ts'
import { clientGreeting, type MessageCase } from './clientMessages.ts'

export const maxNeedText = 200

export const needPriorities: { key: NeedPriority; label: string }[] = [
  { key: 'must', label: '一定要' },
  { key: 'want', label: '想要' },
  { key: 'budget', label: '有預算再做' },
]

export const needKinds: typeof needPriorities = [...needPriorities, { key: 'fact', label: '家裡狀況' }]

export const needStatuses: { key: NeedStatus; label: string }[] = [
  { key: 'open', label: '還沒處理' },
  { key: 'planned', label: '已排進設計' },
  { key: 'skipped', label: '這次不做' },
]

export function priorityLabel(priority: NeedPriority): string {
  return needKinds.find(({ key }) => key === priority)?.label ?? ''
}

export function needsPath(caseId: number, from: 'proposals' | 'quotes' = 'proposals'): string {
  return `${listPath('needs', caseId)}${from === 'quotes' ? '?from=quotes' : ''}`
}

type Placed = Pick<NeedLine, 'space' | 'text'>

export function needTitle({ space, text }: Placed): string {
  return `${space}：${text}`
}

export function foldNeed({ space, text }: Placed): string {
  return `${foldText(space)}\n${foldText(text)}`
}

export function alreadyListed(listed: Placed[], input: Placed): boolean {
  return listed.some((need) => foldNeed(need) === foldNeed({ space: input.space.trim() || wholeHome, text: input.text }))
}

const problemWords = /漏水|滲水|漏電|跳電|壁癌|發霉|霉味|潮濕|受潮|積水|淹水|倒灌|堵塞|阻塞|塞住|龜裂|裂縫|裂開|剝落|脫落|鬆動|白蟻|蛀蟲|生鏽|鏽蝕|臭味|異味|壞掉|壞了|故障|水壓不足/

export function usualPriority(text: string): NeedPriority {
  return problemWords.test(text) ? 'must' : 'want'
}

export function withNeedText<T extends Pick<NeedInput, 'text' | 'priority'>>(need: T, text: string): T {
  return { ...need, text, priority: need.priority === usualPriority(need.text) ? usualPriority(text) : need.priority }
}

export const blankNeed: NeedInput = { space: wholeHome, text: '', priority: 'want', sourceKey: '' }

export function unsettledMusts(needs: Need[]): Need[] {
  return needs.filter((need) => need.priority === 'must' && need.status === 'open')
}

export function needsProgressText(needs: Need[]): string {
  const wishes = needs.filter((need) => need.priority !== 'fact')
  const facts = needs.length - wishes.length
  if (wishes.length === 0) {
    return `家裡狀況 ${facts} 項`
  }
  const musts = needs.filter((need) => need.priority === 'must')
  const open = unsettledMusts(needs).length
  const settled = wishes.filter((need) => need.status !== 'open').length
  const mustText = musts.length === 0 ? '' : open > 0 ? `，「一定要」還有 ${open} 項沒處理` : '，「一定要」都處理了'
  return `共 ${wishes.length} 項，處理了 ${settled} 項${mustText}${facts > 0 ? `（另有家裡狀況 ${facts} 項）` : ''}`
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
  return listChanges(before, after, needTitle, lineChanges)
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
