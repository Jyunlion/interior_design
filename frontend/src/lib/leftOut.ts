import type { LeftOutItem } from '../api/types.ts'
import { foldText, wholeHome } from './clientList.ts'
import { exclusionConflicts, type ExclusionConflict, type QuotedLine } from './exclusionConflicts.ts'
import { exclusionText, maxExclusionLength, maxExclusions } from './exclusions.ts'
import { formatQuantity, parseQuantity } from './format.ts'
import { placedName } from './itemSpaces.ts'
import type { DraftItem } from './items.ts'

export type Wording = { exclusions: string[]; leftOut: LeftOutItem[] }

export type GoneItem = { item: DraftItem; how: LeftOutItem['how'] }

type Named = { name: string; space?: string }

type Gone = LeftOutItem & { unit: string; quantityMilli: number }

const maxLeftOut = 300
const endings: Record<LeftOutItem['how'], string> = { later: '（之後再做）', drop: '（這次不做）' }

function identity({ name, space }: Named): string {
  const place = foldText(space ?? '')
  return `${name.trim().split(/\s+/).join(' ')}|${place === wholeHome ? '' : place}`
}

function countOf(item: Named, items: QuotedLine[]): number {
  return items.filter((other) => !other.deduction && identity(other) === identity(item)).length
}

function sameLine(line: string, other: string): boolean {
  return foldText(line) === foldText(other)
}

function lineOf(names: string[], how: LeftOutItem['how']): string {
  const room = maxExclusionLength - endings[how].length
  const text = names.join('、')
  return exclusionText((text.length > room ? `${text.slice(0, room - 1)}…` : text) + endings[how])
}

function calledName({ name, space, left, unit, quantityMilli }: Gone): string {
  const called = name.includes(space) ? name : placedName({ name, space })
  return left > 0 ? `${called} ${formatQuantity(quantityMilli)} ${unit}` : called
}

function gathered(gone: GoneItem[], kept: DraftItem[]): Gone[] {
  const found: Gone[] = []
  for (const { item, how } of gone.filter(({ item: { name, deduction } }) => name.trim() && !deduction)) {
    const quantityMilli = parseQuantity(item.quantity) ?? 0
    const unit = item.unit.trim()
    const known = found.find((other) => other.how === how && other.unit === unit && identity(other) === identity(item))
    if (known) {
      known.quantityMilli += quantityMilli
    } else {
      found.push({ trade: item.trade.trim(), name: item.name.trim(), space: item.space?.trim() ?? '', how, left: countOf(item, kept), line: '', pending: true, unit, quantityMilli })
    }
  }
  return found
}

function sharedLines(gone: Gone[], how: LeftOutItem['how']): Gone[][] {
  const lines: Gone[][] = []
  const room = maxExclusionLength - endings[how].length
  for (const item of gone.filter((other) => other.how === how)) {
    const last = lines.at(-1)
    if (last && [...last, item].map(calledName).join('、').length <= room) {
      last.push(item)
    } else {
      lines.push([item])
    }
  }
  return lines
}

export function withoutEarlier({ exclusions, leftOut }: Wording, again: Named[]): Wording {
  const ids = again.map(identity)
  const staying = leftOut.filter((item) => !ids.includes(identity(item)))
  const freed = leftOut.filter(({ line }) => line && !staying.some((item) => sameLine(item.line, line)))
  return { exclusions: exclusions.filter((text) => !freed.some(({ line }) => sameLine(line, text))), leftOut: staying }
}

export function withLeftOut(before: Wording, gone: GoneItem[], kept: DraftItem[]): Wording & { proposed: number; unwritten: number } {
  const items = gathered(gone, kept)
  const { exclusions, leftOut } = withoutEarlier(before, items)
  const room = Math.max(maxExclusions - exclusions.length, 0)
  const lines = items.length <= room ? items.map((item) => [item]) : [...sharedLines(items, 'later'), ...sharedLines(items, 'drop')]
  const written = [...exclusions]
  const added = lines.flatMap((together, index): LeftOutItem[] => {
    const text = lineOf(together.map(calledName), together[0].how)
    const known = written.find((line) => sameLine(line, text))
    const line = known ?? (index < room ? text : '')
    if (line && !known) {
      written.push(line)
    }
    return together.map(({ trade, name, space, how, left }) => ({ trade, name, space, how, left, line, pending: line !== '' }))
  })
  return { exclusions: written, leftOut: [...leftOut, ...added].slice(-maxLeftOut), proposed: written.length - exclusions.length, unwritten: added.filter(({ line }) => !line).length }
}

function writtenAs(text: string, leftOut: LeftOutItem[]): LeftOutItem[] {
  return leftOut.filter(({ line }) => line !== '' && sameLine(line, text))
}

export function pendingLines({ exclusions, leftOut }: Wording): string[] {
  return exclusions.filter((text) => writtenAs(text, leftOut).some(({ pending }) => pending))
}

export function confirmLeftOut(leftOut: LeftOutItem[], text?: string): LeftOutItem[] {
  return leftOut.map((item) => (text === undefined || sameLine(item.line, text) ? { ...item, pending: false } : item))
}

export function reworded(leftOut: LeftOutItem[], from: string, to: string): LeftOutItem[] {
  return from.trim() ? leftOut.map((item) => (item.line && sameLine(item.line, from) ? { ...item, line: to } : item)) : leftOut
}

export type WordingConflict = ExclusionConflict & { onlyThis?: boolean }

export function wordingConflicts({ exclusions, leftOut }: Wording, items: QuotedLine[]): WordingConflict[] {
  return exclusions.flatMap((text): WordingConflict[] => {
    const own = writtenAs(text, leftOut)
    if (own.length === 0) {
      return exclusionConflicts([text], items)
    }
    const back = own.find((item) => countOf(item, items) > item.left)
    const line = back && items.find((item) => !item.deduction && identity(item) === identity(back))
    return line ? [{ exclusion: text, item: line.name.trim(), key: line.key, onlyThis: own.length === 1 }] : []
  })
}
