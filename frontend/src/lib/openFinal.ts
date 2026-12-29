import type { CaseClientTodo, CaseSummary, ClientTodoKind, OpenFinalItem, ReadinessGap } from '../api/types.ts'
import { expiryLabel } from './attention.ts'
import { remindedOnText } from './clientReminders.ts'
import { isExpired } from './clientTodoList.ts'
import { todoExpiresIn } from './clientTodoReminders.ts'
import { startsSoon } from './crewReadiness.ts'
import { groupByCrew, type OpenGroup } from './finalDesign.ts'
import { leftOpenText } from './leftOpen.ts'
import { listNames } from './clientListNames.ts'

type GapKind = ReadinessGap['kind']

const todoKinds: Partial<Record<GapKind, ClientTodoKind>> = {
  quote: 'quote',
  change_order: 'change_order',
  needs: 'needs',
  outlets: 'outlets',
  cabinets: 'cabinets',
  lights: 'lights',
  doors: 'doors',
  aircons: 'aircons',
  proposal: 'proposal',
  drawing: 'drawing',
  selections: 'selections',
  sizes: 'item_sizes',
}

type QuoteBlocks = Pick<CaseSummary, 'outdatedCreditQuotes'>

function isBlocked(gap: ReadinessGap, { outdatedCreditQuotes = [] }: QuoteBlocks): boolean {
  return gap.kind === 'quote' && outdatedCreditQuotes.includes(gap.id ?? 0)
}

export function todoOf(gap: ReadinessGap, todos: CaseClientTodo[]): CaseClientTodo | undefined {
  const kind = todoKinds[gap.kind]
  return kind && todos.find((todo) => todo.kind === kind && (gap.id === undefined || todo.targetId === gap.id))
}

export function clientCanAct(gap: ReadinessGap, todo: CaseClientTodo | undefined, blocks: QuoteBlocks): todo is CaseClientTodo {
  if (!todo?.token || todo.unsent || todo.edited || todo.asked || gap.asked || gap.edited || gap.leftOpen) {
    return false
  }
  return (gap.sent || gap.kind === 'sizes') && !isExpired(todo) && !isBlocked(gap, blocks)
}

export type OpenByOwner = { client: OpenFinalItem[]; designer: OpenFinalItem[]; waiting: CaseClientTodo[] }

export function openByOwner(open: OpenFinalItem[], todos: CaseClientTodo[], blocks: QuoteBlocks): OpenByOwner {
  const client = open.filter((gap) => clientCanAct(gap, todoOf(gap, todos), blocks))
  const asked = new Set(client.map((gap) => todoOf(gap, todos)))
  return { client, designer: open.filter((gap) => !client.includes(gap)), waiting: todos.filter((todo) => asked.has(todo)) }
}

const fewLater = 3

export function soonAndLater(items: OpenFinalItem[], today: string): { soon: OpenGroup[]; later: OpenGroup[] } {
  const groups = groupByCrew(items)
  const near = groups.filter(({ crew }, at) => at === 0 || (crew !== null && startsSoon(crew.startsOn, today)))
  const later = groups.filter((group) => !near.includes(group))
  return countItems(later) > fewLater ? { soon: near, later } : { soon: groups, later: [] }
}

export function countItems(groups: OpenGroup[]): number {
  return groups.reduce((sum, { items }) => sum + items.length, 0)
}

export type RowText = { title: string; note: string }

const listedNames = 3

function namesText(names: string[]): string {
  return names.length > listedNames ? `${names.slice(0, listedNames).join('、')}等 ${names.length} 項` : names.join('、')
}

function unsentText({ asked, edited, leftOpen, undecided = 0 }: ReadinessGap, ask: string): string {
  if (leftOpen) {
    return leftOpenText(undecided)
  }
  if (edited) {
    return '有修改還沒傳給業主確認'
  }
  return asked ? '業主請你修改' : `還沒傳給業主${ask}`
}

function titleOf({ kind, names = [] }: ReadinessGap): string {
  switch (kind) {
    case 'needs':
    case 'needs_review':
      return listNames.needs
    case 'outlets':
    case 'outlets_review':
      return listNames.outlets
    case 'cabinets':
    case 'cabinets_review':
      return listNames.cabinets
    case 'lights':
    case 'lights_review':
      return listNames.lights
    case 'doors':
    case 'doors_review':
      return listNames.doors
    case 'aircons':
    case 'aircons_review':
      return listNames.aircons
    case 'change_order':
      return `變更單 ${names[0]}`
    default:
      return namesText(names)
  }
}

function designerNote(gap: ReadinessGap, todo: CaseClientTodo | undefined, blocks: QuoteBlocks): string {
  switch (gap.kind) {
    case 'quote':
      if (isBlocked(gap, blocks)) {
        return '設計費折抵變了，要先更新報價'
      }
      if (todo && isExpired(todo)) {
        return '過期了，業主不能簽'
      }
      return unsentText(gap, '確認')
    case 'needs':
    case 'outlets':
    case 'cabinets':
    case 'lights':
    case 'doors':
    case 'aircons':
      return unsentText(gap, '確認')
    case 'needs_review':
    case 'outlets_review':
    case 'cabinets_review':
    case 'lights_review':
    case 'doors_review':
    case 'aircons_review':
      return `業主補充或寫了備註，${gap.count ?? 0} 項還沒看過`
    case 'drawing':
      return gap.edited ? '業主簽的是舊版，這版還沒傳給業主簽' : unsentText(gap, '簽')
    case 'surfaces':
      return leftOpenText(gap.undecided ?? 0)
    case 'change_order':
      return unsentText(gap, '簽')
    case 'proposal':
      return unsentText(gap, '')
    case 'selections':
      return '選材・還沒傳給業主確認'
    case 'selection_options':
      return '業主都不喜歡，要補新選項'
    case 'selection_price':
      return gap.beforeSigning ? '有價差，還沒放進報價' : '有價差，還沒做成變更單'
    case 'sizes':
      return '家電家具尺寸・業主還沒填'
    case 'sizes_changed':
      return '業主改了已用在圖上的尺寸'
    default:
      return ''
  }
}

export function designerRow(gap: ReadinessGap, todo: CaseClientTodo | undefined, blocks: QuoteBlocks): RowText {
  return { title: titleOf(gap), note: designerNote(gap, todo, blocks) }
}

const waitingAbout: Partial<Record<GapKind, string>> = { selections: '選材', sizes: '家電家具尺寸' }

export function waitingRow(gap: ReadinessGap, todo: CaseClientTodo, today: string): RowText {
  const waited = todo.waitingDays > 0 ? `等了 ${todo.waitingDays} 天` : todo.since ? '今天傳的' : ''
  const expires = todoExpiresIn(todo, today)
  const note = [waitingAbout[gap.kind], waited, expires === null ? '' : expiryLabel('報價', expires), remindedOnText(todo.lastRemindedAt, todo.remindCount)]
  return { title: titleOf(gap), note: note.filter(Boolean).join('・') }
}
