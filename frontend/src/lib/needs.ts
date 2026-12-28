import type { Need, NeedInput, NeedLine, NeedPriority, NeedStatus } from '../api/types.ts'
import { foldText, listChanges, wholeHome } from './clientList.ts'
import type { MessageCase } from './myWords.ts'
import { toCaseClient } from './myWords.ts'

export const maxNeedText = 200

export const needPriorities: { key: NeedPriority; label: string }[] = [
  { key: 'must', label: '一定要' },
  { key: 'want', label: '想要' },
  { key: 'budget', label: '有預算再做' },
]

export const needKinds: typeof needPriorities = [...needPriorities, { key: 'fact', label: '家裡狀況' }]

export const needStatuses: readonly NeedStatus[] = ['open', 'planned', 'skipped']

export function isNeedStatus(status: string): status is NeedStatus {
  return needStatuses.some((known) => known === status)
}

export function priorityLabel(priority: NeedPriority): string {
  return needKinds.find(({ key }) => key === priority)?.label ?? ''
}

const avoidedStart = /^(?:不要(?!忘)|不喜歡|不想|避免|討厭)\s*/
export const reasonStart = /^(?:因為|因|怕|會|太|很|容易|不好|不然|免得|以免|擔心|覺得)/
const askInside = /.{2,}(?:\s(?:要|想|放|做|改|換|裝|留|加|用|希望|但)|改成|改放|改做|改用|改裝|改為|換成|換做|而是|但要|想要|希望|(?<![不需重主必只])要(?!求))/

function onlyAvoids(text: string): boolean {
  const [first, ...others] = text.trim().split(/[，,。；;！!\n]+/).map((part) => part.trim()).filter(Boolean)
  const avoided = avoidedStart.test(first ?? '') && !askInside.test(first.replace(avoidedStart, ''))
  return avoided && others.every((part) => avoidedStart.test(part) || reasonStart.test(part))
}

export function isAvoided({ text, priority }: Pick<NeedLine, 'text' | 'priority'>): boolean {
  return priority !== 'fact' && onlyAvoids(text)
}

const avoidedLabels: Partial<Record<NeedPriority, string>> = { must: '一定不要', want: '不要' }

export function needBadge(need: Pick<NeedLine, 'text' | 'priority'>): { tone: string; label: string } {
  const avoidedLabel = isAvoided(need) && avoidedLabels[need.priority]
  return avoidedLabel ? { tone: 'avoid', label: avoidedLabel } : { tone: need.priority, label: priorityLabel(need.priority) }
}

export function plannedLabel(need: Pick<NeedLine, 'text' | 'priority'>): string {
  return isAvoided(need) ? '已避開' : '已排進設計'
}

export function skippedLabel(need: Pick<NeedLine, 'text' | 'priority'>): string {
  return isAvoided(need) ? '避不開' : '這次不做'
}

export function needStatusLabel(need: Pick<NeedLine, 'text' | 'priority'>, status: NeedStatus): string {
  return { open: '還沒處理', planned: plannedLabel(need), skipped: skippedLabel(need) }[status]
}

export function mustsText(musts: Pick<NeedLine, 'text' | 'priority'>[]): string {
  const avoided = musts.filter(isAvoided).length
  return [avoided < musts.length && '「一定要」', avoided > 0 && '「一定不要」'].filter(Boolean).join('和')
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
  const settled = wishes.filter((need) => need.status !== 'open').length
  return `共 ${wishes.length} 項，處理了 ${settled} 項${facts > 0 ? `（另有家裡狀況 ${facts} 項）` : ''}`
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
    changes.push(`「${needTitle(after)}」從「${needBadge({ ...after, priority: before.priority }).label}」改成「${needBadge(after).label}」`)
  }
  if (before.skipReason !== after.skipReason) {
    changes.push(after.skipReason ? `「${needTitle(after)}」${skippedLabel(after)}：${after.skipReason}` : `「${needTitle(after)}」改成會${isAvoided(after) ? '避開' : '做'}`)
  }
  return changes
}

export function needChanges(before: NeedLine[], after: NeedLine[]): string[] {
  return listChanges(before, after, needTitle, lineChanges)
}

export function needsMessage(caseData: MessageCase, again: boolean): string {
  const what = again
    ? '的需求清單有更新，改了哪裡都標在最上面，麻煩點連結再看一次並按確認：'
    : '您說過的需求，我依空間整理成一張清單。麻煩點連結看有沒有漏掉或寫錯，可以直接補充，沒問題請按確認：'
  return toCaseClient(caseData, `「${caseData.name}」${what}`)
}
