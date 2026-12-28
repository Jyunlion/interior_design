import type { BeforeAfter, CaseCrewAssignment, CrewAssignment, CrewCabinetLine, CrewContentChange, CrewDates, CrewDoorLine, CrewAirconLine, CrewDrawingStatus, CrewLightLine, CrewOutletLine } from '../api/types.ts'
import { cabinetChanges, cabinetMakeup } from './cabinets.ts'
import { coverHoldLine } from './coverHolds.ts'
import { crewDateChangeMessage, sameDates, shortRange } from './crewDateChange.ts'
import { contentSectionNames, type CrewContentSection } from './crewSections.ts'
import { formatShortDateTime } from './format.ts'
import { payMessageLine } from './crewPay.ts'
import { doorChanges } from './doors.ts'
import { airconChanges } from './aircons.ts'
import { lightChanges } from './lights.ts'
import { toCrew } from './myWords.ts'
import { outletChanges } from './outlets.ts'
import { pinChangeLines } from './pinChanges.ts'
import { tradeHeading } from './tradeGroups.ts'

export const changesSeenLabel = '知道改了哪裡'

export type ChangeSection = { key: CrewContentSection; name: string; lines: string[] }

const listedOneByOne = 3
const messageLines = 8
const messageNoteLength = 60
const alikeEnough = 0.5

function pairsOf(text: string): string[] {
  const letters = [...text.replace(/\s+/g, '')]
  return letters.length < 2 ? letters : letters.slice(1).map((letter, index) => letters[index] + letter)
}

function likeness(a: string, b: string): number {
  const left = pairsOf(a)
  const right = pairsOf(b)
  const shared = left.filter((pair) => {
    const at = right.indexOf(pair)
    return at >= 0 && right.splice(at, 1).length > 0
  }).length
  return (2 * shared) / (left.length + shared + right.length || 1)
}

function reworded(line: string, candidates: string[]): string | undefined {
  const [best] = candidates.map((text) => ({ text, score: likeness(line, text) })).sort((a, b) => b.score - a.score)
  return best && best.score >= alikeEnough ? best.text : undefined
}

export function standardChanges({ before, after }: BeforeAfter<string[]>): string[] {
  let added = after.filter((line) => !before.includes(line))
  const changed: string[] = []
  const removed: string[] = []
  for (const line of before.filter((old) => !after.includes(old))) {
    const replacement = reworded(line, added)
    if (replacement === undefined) {
      removed.push(`拿掉「${line}」`)
    } else {
      changed.push(`「${line}」改成「${replacement}」`)
      added = added.filter((other) => other !== replacement)
    }
  }
  return [...changed, ...added.map((line) => `新增「${line}」`), ...removed]
}

function noteChange({ before, after }: BeforeAfter<string>): string {
  if (!before) {
    return `新增「${after}」`
  }
  return after ? `原本「${before}」，改成「${after}」` : `拿掉「${before}」`
}

function wholeList<T>({ before, after }: BeforeAfter<T[]>, unit: string, each: () => string[], makeup = ''): string[] {
  if (before.length === 0 && after.length > listedOneByOne) {
    return [`新增 ${after.length} ${unit}${makeup && `（${makeup}）`}`]
  }
  return after.length === 0 && before.length > listedOneByOne ? [`${before.length} ${unit}全部拿掉`] : each()
}

export function changeSections({ standards, note, outlets, lights, doors, aircons, cabinets, pins = [] }: CrewContentChange): ChangeSection[] {
  const lines: Record<CrewContentSection, string[]> = {
    standards: standards ? wholeList(standards, '條', () => standardChanges(standards)) : [],
    note: note ? [noteChange(note)] : [],
    outlets: outlets ? wholeList<CrewOutletLine>(outlets, '項', () => outletChanges(outlets.before, outlets.after)) : [],
    lights: lights ? wholeList<CrewLightLine>(lights, '項', () => lightChanges(lights.before, lights.after)) : [],
    doors: doors ? wholeList<CrewDoorLine>(doors, '項', () => doorChanges(doors.before, doors.after)) : [],
    aircons: aircons ? wholeList<CrewAirconLine>(aircons, '項', () => airconChanges(aircons.before, aircons.after)) : [],
    cabinets: cabinets ? wholeList<CrewCabinetLine>(cabinets, '座', () => cabinetChanges(cabinets.before, cabinets.after), cabinetMakeup(cabinets.after)) : [],
    pins: pinChangeLines(pins),
  }
  return (['standards', 'note', 'outlets', 'lights', 'doors', 'aircons', 'cabinets', 'pins'] as const).filter((key) => lines[key].length > 0).map((key) => ({ key, name: contentSectionNames[key], lines: lines[key] }))
}

type Watched = Pick<CaseCrewAssignment, 'dateChange' | 'datesSeenAt' | 'startsOn' | 'endsOn' | 'contentChange' | 'drawingUpdates'>

export function datesUnseen({ dateChange, datesSeenAt }: Pick<CrewAssignment, 'dateChange' | 'datesSeenAt'>): boolean {
  return Boolean(dateChange) && datesSeenAt === null
}

function changedNames({ contentChange, drawingUpdates = [] }: Pick<Watched, 'contentChange' | 'drawingUpdates'>): string[] {
  return [...(contentChange ? changeSections(contentChange).map(({ name }) => name) : []), ...(drawingUpdates.length > 0 ? ['圖面'] : [])]
}

export function unseenChangeText(assignment: Watched, drawingsListed = false): string {
  const names = changedNames(assignment).join('、')
  if (!names || (drawingsListed && !assignment.contentChange && !datesUnseen(assignment))) {
    return ''
  }
  return datesUnseen(assignment) ? `日期改成 ${shortRange(assignment)}，也改了${names}，師傅還沒看過` : `改了${names}，師傅還沒看過`
}

export function changesSeenText({ contentSeenAt, contentChange, doneAt }: Pick<CrewAssignment, 'contentSeenAt' | 'contentChange' | 'doneAt'>): string {
  return contentSeenAt && !contentChange && !doneAt ? `師傅 ${formatShortDateTime(contentSeenAt)} 看過修改的內容` : ''
}

export type CrewNews = { assignment: CaseCrewAssignment; before?: CrewDates; token: string }

export function crewNewsTitle({ assignment, before }: Pick<CrewNews, 'assignment' | 'before'>): string {
  return `${[...(before ? ['日期'] : []), ...changedNames(assignment)].join('、')}改了，告訴師傅`
}

function drawingLine({ title, version, changes }: CrewDrawingStatus): string {
  const notes = changes.map(({ note }) => note).filter(Boolean)
  return `圖面：${title} 第 ${version} 版${notes.length > 0 ? `（${notes.join('；')}）` : ''}`
}

function shortened(text: string): string {
  const letters = [...text.replace(/\s+/g, ' ')]
  return letters.length > messageNoteLength ? `${letters.slice(0, messageNoteLength).join('')}…」` : letters.join('')
}

function sectionLine({ key, name }: Pick<ChangeSection, 'key' | 'name'>, line: string): string {
  return `${name}：${key === 'pins' ? line : shortened(line)}`
}

function contentLines(change: CrewContentChange): string[] {
  return changeSections(change).flatMap((section) => (section.key === 'note' && change.note?.after ? [sectionLine(section, `「${change.note.after}」`)] : section.lines.map((line) => sectionLine(section, line))))
}

export function changesBeyondNote(change: CrewContentChange, note: string): ChangeSection[] {
  const written = note.replace(/\s+/g, ' ')
  const unmentioned = ({ note: instruction, ...rest }: CrewContentChange): CrewContentChange =>
    instruction && contentLines({ note: instruction }).every((line) => written.includes(line)) ? rest : { ...rest, note: instruction }
  return changeSections(unmentioned(change))
    .map((section) => ({ ...section, lines: section.lines.filter((line) => !written.includes(sectionLine(section, line))) }))
    .filter(({ lines }) => lines.length > 0)
}

const reworkIntro = '您回報完工時還沒看到這些修改，麻煩回來補做：'
const reworkRest = '・其他修改請看連結'

export function doneChangeTitle(change: CrewContentChange): string {
  return `師傅回報時還沒看到這次修改：${changeSections(change).map(({ name }) => name).join('、')}`
}

export function doneChangeLines(change: CrewContentChange): string[] {
  return contentLines(change)
}

export function doneChangeReworkNote(change: CrewContentChange, limit: number): string {
  const lines = contentLines(change).map((line) => `・${line}`)
  const whole = [reworkIntro, ...lines].join('\n')
  if (whole.length <= limit) {
    return whole
  }
  let note = reworkIntro
  for (const line of lines) {
    if (note.length + line.length + reworkRest.length + 2 > limit) {
      break
    }
    note += `\n${line}`
  }
  return `${note}\n${reworkRest}`
}

const movesOutlets = (change?: CrewContentChange) => Boolean(change?.outlets || change?.pins?.some(({ kind }) => kind === 'outlet'))

function whatElseMatters(assignment: CaseCrewAssignment): string {
  const { contentChange, coverHolds, drawingUpdates } = assignment
  const names = changedNames(assignment).join('、')
  const hold = coverHoldLine(coverHolds)
  if (!names || hold) {
    return `${names && `也改了${names}。`}${hold}`
  }
  const caution = contentChange?.cabinets ? '，照舊尺寸下料的櫃子請先停' : contentChange?.doors ? '，照舊尺寸做的門請先停' : contentChange?.aircons ? '，照舊位置配的冷氣管線請先停' : contentChange?.lights ? '，照舊表開孔的燈請先停' : drawingUpdates?.length ? '，舊圖請不要再照著做' : movesOutlets(contentChange) ? '，等業主確認後再開槽' : ''
  return `也改了${names}${caution}。`
}

export function crewNewsMessage({ assignment, before }: Pick<CrewNews, 'assignment' | 'before'>, link: string, withPay = false): string {
  const { contentChange, drawingUpdates = [] } = assignment
  const payLine = withPay ? payMessageLine(assignment) : ''
  if (before) {
    return crewDateChangeMessage(assignment, before, link, whatElseMatters(assignment), payLine)
  }
  const lines = [...drawingUpdates.map(drawingLine), ...(contentChange ? contentLines(contentChange) : [])]
  const listed = lines.length > messageLines ? [...lines.slice(0, messageLines), `還有 ${lines.length - messageLines} 項，連結裡都有列`] : lines
  return toCrew(assignment.crewName, [
    `「${assignment.caseName}」${tradeHeading(assignment.trade)}有修改，麻煩看一下：`,
    ...[...listed, ...(payLine ? [payLine] : [])].map((line) => `・${line}`),
    ...(drawingUpdates.length > 0 ? ['手機裡存的舊圖請不要再照著做。'] : []),
    ...(movesOutlets(contentChange) ? ['開關插座要等業主確認後再開槽，有沒有確認請看連結。'] : []),
    ...(contentChange?.cabinets ? ['已經照舊尺寸下料的櫃子請先停下來，跟我對過再繼續。'] : []),
    ...(contentChange?.lights ? ['還沒開孔或裝上的燈，請照新的燈具表做。'] : []),
    ...(contentChange?.doors ? ['已經照舊尺寸做的門框或訂的門請先停下來，跟我對過再繼續。'] : []),
    ...(contentChange?.aircons ? ['已經照舊位置配的冷氣管線、拉的電請先停下來，跟我對過再繼續。'] : []),
    `請按連結看最新的內容：${link}`,
    '有問題再跟我說，謝謝！',
  ].join('\n'), 'visitChange')
}

function sameContent(a?: CrewContentChange, b?: CrewContentChange): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

export function newsAfterSaving(before: CaseCrewAssignment, saved: (CrewAssignment & { shareToken: string }) | undefined): CrewNews | null {
  if (!saved?.shareToken) {
    return null
  }
  const datesMoved = !saved.doneAt && saved.dateChange !== undefined && !sameDates(before, saved)
  const contentMoved = saved.contentChange !== undefined && !sameContent(before.contentChange, saved.contentChange)
  if (!datesMoved && !contentMoved) {
    return null
  }
  return { assignment: { ...before, ...saved, contentChange: saved.contentChange, dateChange: saved.dateChange }, before: saved.dateChange, token: saved.shareToken }
}
