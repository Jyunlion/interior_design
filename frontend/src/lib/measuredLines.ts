import type { CatalogItem, Measurement } from '../api/types.ts'
import { normalizedName } from './catalogSuggestions.ts'
import { formatQuantity } from './format.ts'
import { insertInSiteOrder, blankItem, fromCatalog, type DraftItem } from './items.ts'
import { sumMeasurements, unitKind, type MeasuredSum, type MeasurementKind } from './measurements.ts'
import { roomsNamedIn } from './roomNames.ts'
import { sameTrade } from './tradeKey.ts'

export type MeasureBasis = 'floor' | 'ceiling' | 'wall' | 'floorWall' | 'perimeter'

export const basisLabels: Record<MeasureBasis, string> = { floor: '地坪', ceiling: '天花', wall: '牆面', floorWall: '地坪＋牆面', perimeter: '周長' }

export type MeasuredWork = {
  key: string
  trade: string
  name: string
  unit: string
  basis: MeasureBasis | null
  catalogItem: CatalogItem | null
}

export type ConflictChoice = 'update' | 'add' | 'skip'

export type WorkSetting = { basis: MeasureBasis | null; rooms?: number[]; choice?: ConflictChoice }

type MeasuredLine = { room: string; quantity: string }

type Replacement = { updates: Map<string, string>; additions: MeasuredLine[] }

export type WorkPlan = {
  work: MeasuredWork
  sum: MeasuredSum | null
  lines: MeasuredLine[]
  existing: DraftItem[]
  existingText: string
  replacement: Replacement
  choices: ConflictChoice[]
  choice: ConflictChoice
  problem: string
}

export type LineMode = 'total' | 'perRoom'

const commonWorks: Omit<MeasuredWork, 'key' | 'catalogItem'>[] = [
  { trade: '保護', name: '地面保護工程', unit: '坪', basis: 'floor' },
  { trade: '泥作', name: '地坪磁磚鋪設', unit: '坪', basis: 'floor' },
  { trade: '木作', name: '超耐磨木地板', unit: '坪', basis: 'floor' },
  { trade: '清潔', name: '細清', unit: '坪', basis: 'floor' },
  { trade: '木作', name: '平釘天花板', unit: '坪', basis: 'ceiling' },
  { trade: '油漆', name: '天花板乳膠漆', unit: '坪', basis: 'ceiling' },
  { trade: '油漆', name: '壁面乳膠漆', unit: '坪', basis: 'wall' },
  { trade: '木作', name: '踢腳板', unit: '尺', basis: 'perimeter' },
  { trade: '木作', name: '天花線板', unit: '尺', basis: 'perimeter' },
]

const roomEdgePattern = /踢腳|線板|收邊/
const partitionPattern = /隔間|砌/
const floorWallPattern = /地(坪|面|板|磚)?[、及和與跟／/＋+\s]*(壁|牆)|(壁|牆)(面|磚)?[、及和與跟／/＋+\s]*地/
const ceilingPattern = /天|平頂/
const areaPatterns: [MeasureBasis, RegExp][] = [
  ['ceiling', /天花|平頂/],
  ['wall', /牆|壁/],
  ['floor', /地|保護|清/],
]

function guessBasis(name: string, kind: MeasurementKind): MeasureBasis | null {
  if (kind === 'perimeter') {
    return 'perimeter'
  }
  if (partitionPattern.test(name)) {
    return null
  }
  if (floorWallPattern.test(name)) {
    return ceilingPattern.test(name) ? null : 'floorWall'
  }
  const matched = areaPatterns.filter(([, pattern]) => pattern.test(name))
  return matched.length === 1 ? matched[0][0] : null
}

export function catalogWork(item: CatalogItem): MeasuredWork | null {
  const kind = unitKind(item.unit)
  if (!kind || (kind === 'perimeter' && !roomEdgePattern.test(item.name))) {
    return null
  }
  return { key: `catalog-${item.id}`, trade: item.trade, name: item.name, unit: item.unit, basis: guessBasis(item.name, kind), catalogItem: item }
}

export function measuredWorks(catalog: CatalogItem[]): MeasuredWork[] {
  const fromLibrary = catalog.map(catalogWork).filter((work) => work !== null)
  const known = new Set(fromLibrary.map((work) => normalizedName(work.name)))
  const common = commonWorks.filter((work) => !known.has(normalizedName(work.name))).map((work) => ({ ...work, key: `common-${work.name}`, catalogItem: null }))
  return [...fromLibrary, ...common]
}

export function measuredQuantity({ name, unit }: Pick<DraftItem, 'name' | 'unit'>, spaces: Measurement[]): number | null {
  const kind = unitKind(unit)
  const basis = kind && (kind !== 'perimeter' || roomEdgePattern.test(name)) ? guessBasis(name, kind) : null
  if (!basis) {
    return null
  }
  const rooms = roomsNamedIn(name, spaces)
  const { tenths, withoutHeight } = sumMeasurements(rooms ? rooms.map((index) => spaces[index]) : spaces, kindFor(basis, unit))
  return withoutHeight.length === 0 && tenths > 0 ? tenths * 100 : null
}

export function isFlatWork(name: string): boolean {
  return ['floor', 'ceiling'].includes(guessBasis(name, 'ping') ?? '')
}

export type WorkGroup = { label: string; works: MeasuredWork[] }

export function groupWorks(works: MeasuredWork[]): WorkGroup[] {
  const order: (MeasureBasis | null)[] = ['floor', 'ceiling', 'wall', 'floorWall', 'perimeter', null]
  return order
    .map((basis) => ({ label: basis ? basisLabels[basis] : '其他', works: works.filter((work) => work.basis === basis) }))
    .filter((group) => group.works.length > 0)
}

export function matchesWork(work: MeasuredWork, query: string): boolean {
  const typed = normalizedName(query)
  return !typed || [work.trade, work.name, work.catalogItem?.brandModel ?? ''].some((text) => normalizedName(text).includes(typed))
}

export function basisChoices(work: MeasuredWork): MeasureBasis[] {
  return unitKind(work.unit) === 'perimeter' ? ['perimeter'] : ['floor', 'ceiling', 'wall', 'floorWall']
}

export function defaultSetting(work: MeasuredWork, spaces: Measurement[]): WorkSetting {
  const rooms = roomsNamedIn(work.name, spaces)
  return rooms ? { basis: work.basis, rooms } : { basis: work.basis }
}

function kindFor(basis: MeasureBasis, unit: string): MeasurementKind {
  if (basis === 'perimeter') {
    return 'perimeter'
  }
  const squareMeters = unitKind(unit) === 'area'
  if (basis === 'wall') {
    return squareMeters ? 'wall' : 'wallPing'
  }
  if (basis === 'floorWall') {
    return squareMeters ? 'floorWall' : 'floorWallPing'
  }
  return squareMeters ? 'area' : 'ping'
}

function isSameWork(work: MeasuredWork, item: DraftItem): boolean {
  const tradeAgrees = !item.trade.trim() || !work.trade.trim() || sameTrade(item.trade, work.trade)
  return !item.deduction && tradeAgrees && normalizedName(item.name) === normalizedName(work.name)
}

function sameUnitAndBrand(work: MeasuredWork, item: DraftItem): boolean {
  const brand = work.catalogItem?.brandModel.trim() ?? ''
  const itemBrand = item.brandModel.trim()
  return item.unit.trim() === work.unit.trim() && (!brand || !itemBrand || brand === itemBrand)
}

function roomOf(item: DraftItem, roomNames: Set<string>): string {
  const note = item.note.trim()
  return item.space?.trim() || (roomNames.has(note) ? note : '')
}

function claimedIndex(line: MeasuredLine, mode: LineMode, items: DraftItem[], roomNames: Set<string>): number {
  const rooms = items.map((item) => roomOf(item, roomNames))
  const sameRoom = rooms.indexOf(line.room)
  return sameRoom >= 0 || mode === 'perRoom' ? sameRoom : rooms.findIndex((room) => !roomNames.has(room))
}

function replacementFor(work: MeasuredWork, lines: MeasuredLine[], mode: LineMode, existing: DraftItem[], roomNames: Set<string>): Replacement | null {
  if (!existing.every((item) => sameUnitAndBrand(work, item))) {
    return null
  }
  const updates = new Map<string, string>()
  const additions: MeasuredLine[] = []
  const unclaimed = [...existing]
  for (const line of lines) {
    const index = claimedIndex(line, mode, unclaimed, roomNames)
    if (index < 0) {
      additions.push(line)
      continue
    }
    updates.set(unclaimed[index].key, line.quantity)
    unclaimed.splice(index, 1)
  }
  const changed = additions.length > 0 || existing.some((item) => updates.get(item.key) !== item.quantity.trim())
  return updates.size > 0 && unclaimed.length === 0 && changed ? { updates, additions } : null
}

function measuredLines(sum: MeasuredSum, mode: LineMode): MeasuredLine[] {
  const wholeName = sum.parts.length === 1 && sum.withoutHeight.length === 0 ? sum.parts[0].name : ''
  const lines = mode === 'total' ? [{ name: wholeName, tenths: sum.tenths }] : sum.parts
  return lines.filter((line) => line.tenths > 0).map((line) => ({ room: line.name, quantity: formatQuantity(line.tenths * 100) }))
}

function planProblem(work: MeasuredWork, basis: MeasureBasis | null, spaces: Measurement[], lines: MeasuredLine[]): string {
  if (spaces.length === 0) {
    return `「${work.name}」還沒選空間`
  }
  if (!basis) {
    return `「${work.name}」還沒選用哪種面積算`
  }
  return lines.length === 0 ? `「${work.name}」算出來是 0，請檢查丈量或取消勾選` : ''
}

export function planWork(work: MeasuredWork, setting: WorkSetting, spaces: Measurement[], allSpaces: Measurement[], mode: LineMode, drafts: DraftItem[]): WorkPlan {
  const measured = setting.rooms ? setting.rooms.map((index) => allSpaces[index]) : spaces
  const sum = setting.basis ? sumMeasurements(measured, kindFor(setting.basis, work.unit)) : null
  const lines = sum ? measuredLines(sum, mode) : []
  const existing = drafts.filter((item) => isSameWork(work, item))
  const roomNames = new Set(allSpaces.map((space) => space.name))
  const existingText = existing.map((item) => `${roomOf(item, roomNames)} ${item.quantity} ${item.unit}`.trim()).join('、')
  const replacement = replacementFor(work, lines, mode, existing, roomNames)
  const choices: ConflictChoice[] = existing.length === 0 ? ['add'] : replacement ? ['update', 'add', 'skip'] : ['add', 'skip']
  const fallback = existing.length === 0 ? 'add' : replacement ? 'update' : 'skip'
  const choice = setting.choice && choices.includes(setting.choice) ? setting.choice : fallback
  const problem = setting.choice === 'skip' ? '' : planProblem(work, setting.basis, measured, lines)
  return { work, sum, lines, existing, existingText, replacement: replacement ?? { updates: new Map(), additions: [] }, choices, choice, problem }
}

function newLine(work: MeasuredWork, line: MeasuredLine): DraftItem {
  const base = work.catalogItem ? fromCatalog(work.catalogItem) : { ...blankItem(work.trade), name: work.name, unit: work.unit }
  return { ...base, quantity: line.quantity, ...(line.room ? { space: line.room } : {}) }
}

function addedLines(plan: WorkPlan): MeasuredLine[] {
  if (plan.choice === 'skip') {
    return []
  }
  return plan.choice === 'update' ? plan.replacement.additions : plan.lines
}

export type PlanCounts = { added: number; updated: number }

export function countPlans(plans: WorkPlan[]): PlanCounts {
  return {
    added: plans.reduce((sum, plan) => sum + addedLines(plan).length, 0),
    updated: plans.reduce((sum, plan) => sum + (plan.choice === 'update' ? plan.replacement.updates.size : 0), 0),
  }
}

export function countText({ added, updated }: PlanCounts): string {
  return [added > 0 ? `加入 ${added} 項` : '', updated > 0 ? `更新 ${updated} 項` : ''].filter(Boolean).join('、')
}

export function applyPlans(drafts: DraftItem[], plans: WorkPlan[]): DraftItem[] {
  const updates = new Map(plans.filter((plan) => plan.choice === 'update').flatMap((plan) => [...plan.replacement.updates]))
  const updated = drafts.map((item) => ({ ...item, quantity: updates.get(item.key) ?? item.quantity }))
  return insertInSiteOrder(
    updated,
    plans.flatMap((plan) => addedLines(plan).map((line) => newLine(plan.work, line))),
  )
}
