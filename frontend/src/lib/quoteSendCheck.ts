import type { CaseCashGap, CashLow } from '../api/cashGap.ts'
import type { CatalogItem, LeftOutItem, Need, PaymentMilestone, Selection } from '../api/types.ts'
import { isRequestedAircon } from './airconUnits.ts'
import { isRequested } from './cabinets.ts'
import { foldText } from './clientList.ts'
import { type DefaultUnitMatch, defaultUnitMatches } from './defaultUnit.ts'
import { isRequestedDoor } from './doors.ts'
import type { EstimateComparison } from './estimateCompare.ts'
import type { DraftItem } from './items.ts'
import { pendingLines, type WordingConflict, wordingConflicts } from './leftOut.ts'
import { isRequestedLight, lengthMissing } from './lights.ts'
import { changesSince, type ListCount, type ListedForQuote, type ListRows, type QuoteChange, type QuoteList } from './listQuote.ts'
import { materialPlaces } from './materialWall.ts'
import { unsettledMusts } from './needs.ts'
import { requestedKind } from './outlets.ts'
import { notInQuote } from './quoteCoverage.ts'
import { placeInQuote } from './selectionQuote.ts'
import { scheduleRooms, surfaceLabels } from './surfaces.ts'

export type CheckedList = { list: QuoteList; listed: ListedForQuote | null }

export type LoadedForCheck = { needs?: Need[]; catalog?: CatalogItem[]; selections?: Selection[]; gap?: CaseCashGap; lists: CheckedList[] }

export type UnplacedPick = { id: number; title: string; amount: number }

export type Finding = { keys: string[] } & (
  | { kind: 'studio'; gaps: string[] }
  | { kind: 'needs'; open: Need[] }
  | { kind: 'list'; list: QuoteList; listed: ListedForQuote; missing: ListCount[]; undecided: string[]; none: boolean }
  | { kind: 'changed'; list: QuoteList; changes: QuoteChange[] }
  | { kind: 'selections'; picks: UnplacedPick[] }
  | { kind: 'exclusions'; conflicts: WordingConflict[] }
  | { kind: 'leftOut'; lines: string[] }
  | { kind: 'estimate'; comparison: EstimateComparison }
  | { kind: 'credit'; agreed: number }
  | { kind: 'units'; matches: DefaultUnitMatch[] }
  | { kind: 'milestones' }
  | { kind: 'cash'; gap: CaseCashGap; lowest: CashLow }
  | { kind: 'usual'; title: string }
)

export type SendCheckInput = {
  drafts: DraftItem[]
  exclusions: string[]
  leftOut: LeftOutItem[]
  studioGaps: string[]
  comparison: EstimateComparison | null
  unusedCredit: number
  milestones: PaymentMilestone[] | null
  isRevision: boolean
  usualTitle: string
  remembered: string[]
  loaded: LoadedForCheck
}

const tenThousand = 10_000
const smallestAdvance = 1_000
const measuredUnits = ['尺', '坪', '公尺']

function rememberedUpTo(remembered: string[], prefix: string): number {
  return Math.max(0, ...remembered.filter((key) => key.startsWith(prefix)).map((key) => Number(key.slice(prefix.length)) || 0))
}

function growing(remembered: string[], prefix: string, amount: number): string[] | null {
  return amount > rememberedUpTo(remembered, prefix) ? [`${prefix}${amount}`] : null
}

function missingKey({ field }: QuoteList, { kind, unit, count }: ListCount): string {
  return `list:${field}:${foldText(kind)}${measuredUnits.includes(unit) ? '' : `:${count}`}`
}

const placed = (space: string, what: string) => (what.startsWith(space) ? what : `${space}${what}`)

const wanted = (space: string, what: string) => `業主想加的${space} ${what}`.trim()

function undecidedSurfaces(schedule: NonNullable<ListRows['surfaces']>): string[] {
  const surfaces = scheduleRooms(schedule).flatMap((room) => room.surfaces)
  const used = new Set(surfaces.filter(({ main, parts }) => [main, ...parts].some(({ title }) => title)).map(({ surface }) => surface))
  return surfaces.flatMap(({ space, surface, main, parts }) =>
    [main, ...parts].flatMap(({ part, state, title, amount }) => {
      const place = `${space}${part || surfaceLabels[surface]}`
      if (state === 'unchosen') {
        return used.has(surface) ? [`${place}的材料`] : []
      }
      return title && amount === null ? [`${place}的面積`] : []
    }),
  )
}

export function undecidedForPrice({ aircons = [], doors = [], lights = [], outlets = [], cabinets = [], surfaces }: ListRows): string[] {
  return [
    ...aircons.flatMap((aircon) => (isRequestedAircon(aircon) ? [wanted(aircon.space, aircon.place)] : aircon.coolingW === null ? [`${placed(aircon.space, aircon.kind)}的大小`] : [])),
    ...doors.flatMap((door) => (isRequestedDoor(door) ? [wanted(door.space, door.place)] : door.finish.trim() ? [] : [`${placed(door.space, door.kind)}的材質`])),
    ...lights.flatMap((light) => (isRequestedLight(light) ? [wanted(light.space, light.purpose)] : lengthMissing(light) ? [`${placed(light.space, light.purpose || light.kind)}的長度`] : [])),
    ...outlets.flatMap((outlet) => (outlet.kind === requestedKind ? [wanted(outlet.space, outlet.purpose)] : [])),
    ...cabinets.flatMap((cabinet) => (isRequested(cabinet) ? [wanted(cabinet.space, cabinet.name)] : cabinet.widthCm === null ? [`${placed(cabinet.space, cabinet.name)}的寬度`] : [])),
    ...(surfaces ? undecidedSurfaces(surfaces) : []),
  ]
}

function listFindings({ list, listed }: CheckedList, { drafts, remembered }: SendCheckInput): Finding[] {
  if (!listed) {
    return []
  }
  const absent = notInQuote(list, listed.counts, drafts)
  const missing = absent.filter((count) => !remembered.includes(missingKey(list, count)))
  const waiting = listed.rows ? undecidedForPrice(listed.rows) : []
  const openKeys = growing(remembered, `open:${list.field}:`, waiting.length)
  const undecided = openKeys ? waiting : []
  const changes = changesSince(list, drafts, listed.counts).filter(({ detailOnly }) => !detailOnly)
  const keys = [...missing.map((count) => missingKey(list, count)), ...(openKeys ?? [])]
  return [
    ...(changes.length > 0 ? [{ keys: changes.map(({ kind, now }) => `changed:${list.field}:${kind}:${now}`), kind: 'changed' as const, list, changes }] : []),
    ...(keys.length > 0 ? [{ keys, kind: 'list' as const, list, listed, missing, undecided, none: absent.length === listed.counts.length }] : []),
  ]
}

function unplacedPicks(selections: Selection[], remembered: string[]): Finding[] {
  const picks = materialPlaces(selections, []).flatMap((place): UnplacedPick[] => {
    const inQuote = place.current[0].clientBuys ? null : placeInQuote(place)
    return inQuote?.state === 'open' || inQuote?.state === 'changed' ? [{ id: inQuote.pick.selection.id, title: place.title, amount: inQuote.pick.target }] : []
  })
  const asked = picks.filter((pick) => !remembered.includes(`pick:${pick.id}:${pick.amount}`))
  const keys = asked.map(({ id, amount }) => `pick:${id}:${amount}`)
  return asked.length > 0 ? [{ keys, kind: 'selections', picks: asked }] : []
}

function wordingFindings({ exclusions, leftOut, drafts }: SendCheckInput): Finding[] {
  const conflicts = wordingConflicts({ exclusions, leftOut }, drafts)
  const lines = pendingLines({ exclusions, leftOut })
  return [
    ...(conflicts.length > 0 ? [{ keys: conflicts.map(({ exclusion }) => `exclusion:${exclusion}`), kind: 'exclusions' as const, conflicts }] : []),
    ...(lines.length > 0 ? [{ keys: lines.map((line) => `leftOut:${line}`), kind: 'leftOut' as const, lines }] : []),
  ]
}

function moneyFindings({ comparison, unusedCredit, milestones, isRevision, remembered, loaded: { gap } }: SendCheckInput): Finding[] {
  const over = !isRevision && comparison ? comparison.over : 0
  const overKeys = comparison && growing(remembered, `over:${comparison.version}:`, Math.ceil(over / tenThousand))
  const lowest = gap?.lowest
  const advance = lowest ? -lowest.amount : 0
  const cashKeys = advance >= smallestAdvance ? growing(remembered, 'cash:', Math.ceil(advance / tenThousand)) : null
  return [
    ...(comparison && overKeys ? [{ keys: overKeys, kind: 'estimate' as const, comparison }] : []),
    ...(unusedCredit > 0 && !remembered.includes(`credit:${unusedCredit}`) ? [{ keys: [`credit:${unusedCredit}`], kind: 'credit' as const, agreed: unusedCredit }] : []),
    ...(milestones?.length === 0 && !remembered.includes('milestones') ? [{ keys: ['milestones'], kind: 'milestones' as const }] : []),
    ...(gap && lowest && cashKeys && milestones?.length !== 0 ? [{ keys: cashKeys, kind: 'cash' as const, gap, lowest }] : []),
  ]
}

function unitFindings(drafts: DraftItem[], catalog: CatalogItem[], remembered: string[]): Finding[] {
  const keyOf = ({ item }: DefaultUnitMatch) => `unit:${foldText(item.name)}`
  const matches = defaultUnitMatches(drafts, catalog).filter((match) => !remembered.includes(keyOf(match)))
  const keys = [...new Set(matches.map(keyOf))]
  return matches.length > 0 ? [{ keys, kind: 'units', matches }] : []
}

export function sendFindings(input: SendCheckInput): Finding[] {
  const { drafts, studioGaps, usualTitle, remembered, loaded } = input
  const open = unsettledMusts(loaded.needs ?? [])
  const findings: Finding[] = [
    ...(studioGaps.length > 0 ? [{ keys: ['studio'], kind: 'studio' as const, gaps: studioGaps }] : []),
    ...(open.length > 0 ? [{ keys: open.map(({ id }) => `need:${id}`), kind: 'needs' as const, open }] : []),
    ...(input.isRevision ? [] : loaded.lists.flatMap((checked) => listFindings(checked, input))),
    ...(input.isRevision ? [] : unplacedPicks(loaded.selections ?? [], remembered)),
    ...wordingFindings(input),
    ...moneyFindings(input),
    ...unitFindings(drafts, loaded.catalog ?? [], remembered),
  ]
  const found = findings.filter(({ keys }) => !keys.every((key) => remembered.includes(key)))
  return found.length > 0 && usualTitle ? [...found, { keys: ['usual'], kind: 'usual', title: usualTitle }] : found
}

const namedAtMost = 3

export function someOf(texts: string[]): string {
  return `${texts.slice(0, namedAtMost).join('、')}${texts.length > namedAtMost ? ` 等 ${texts.length} 項` : ''}`
}
