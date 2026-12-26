import type { DimensionLine } from '../api/types.ts'
import { blankMeasurement, maxOpenings, type MeasurementDraft, nextMeasurement, type OpeningDraft, type OpeningKind, openingLabels } from './measurements.ts'

type Side = 'length' | 'width' | 'height'
type Target = { side: Side } | { opening: OpeningKind; side: 'width' | 'height' }

const targets: Record<string, Target> = {
  長: { side: 'length' },
  寬: { side: 'width' },
  天花高: { side: 'height' },
  窗寬: { opening: 'window', side: 'width' },
  窗高: { opening: 'window', side: 'height' },
  門寬: { opening: 'door', side: 'width' },
  門高: { opening: 'door', side: 'height' },
}

const maxHeightCm = 1000

export type TakeChoice = { label: string; drafts: MeasurementDraft[] }

export type Take = { kind: 'taken'; drafts: MeasurementDraft[] } | { kind: 'same' } | { kind: 'refused'; text: string } | { kind: 'ask'; text: string; choices: TakeChoice[]; keep: string }

export type Measured = Pick<DimensionLine, 'label' | 'lengthCm'>

function targetOf(label: string): Target | null {
  return Object.hasOwn(targets, label) ? targets[label] : null
}

export function canTake({ label, lengthCm }: Measured): boolean {
  return targetOf(label) !== null && lengthCm > 0
}

const sameName = (space: string) => (draft: MeasurementDraft) => draft.name.trim() === space.trim()

function openingText({ kind, width, height }: OpeningDraft): string {
  return `${openingLabels[kind]} ${width.trim() || '？'}×${height.trim() || '？'}`
}

export function isTaken(drafts: MeasurementDraft[], space: string, { label, lengthCm }: Measured): boolean {
  const target = targetOf(label)
  const room = drafts.find(sameName(space))
  if (!target || !room) {
    return false
  }
  const cm = String(lengthCm)
  return 'opening' in target ? room.openings.some((opening) => opening.kind === target.opening && opening[target.side].trim() === cm) : room[target.side].trim() === cm && !(target.side === 'height' && room.heightFrom)
}

function takeRoomSide(room: MeasurementDraft, side: Side, { label, lengthCm }: Measured, put: (room: MeasurementDraft) => MeasurementDraft[]): Take {
  const cm = String(lengthCm)
  const now = side === 'height' && room.heightFrom ? '' : room[side].trim()
  const drafts = put({ ...room, [side]: cm, ...(side === 'height' ? { heightFrom: undefined } : {}) })
  return now === '' ? { kind: 'taken', drafts } : { kind: 'ask', text: `${room.name}的${label}現在是 ${now} 公分，照片上是 ${cm}`, choices: [{ label: `改成 ${cm}`, drafts }], keep: `保留 ${now}` }
}

function takeOpeningSide(room: MeasurementDraft, kind: OpeningKind, side: 'width' | 'height', { label, lengthCm }: Measured, put: (room: MeasurementDraft) => MeasurementDraft[]): Take {
  const cm = String(lengthCm)
  const own = room.openings.filter((opening) => opening.kind === kind)
  const filled = (key: string) => put({ ...room, openings: room.openings.map((opening) => (opening.key === key ? { ...opening, [side]: cm } : opening)) })
  const blank = own.find((opening) => opening[side].trim() === '')
  if (blank) {
    return { kind: 'taken', drafts: filled(blank.key) }
  }
  const added = room.openings.length < maxOpenings ? put({ ...room, openings: [...room.openings, { key: blankMeasurement().key, kind, width: '', height: '', count: '1', [side]: cm }] }) : null
  if (own.length === 0) {
    return added ? { kind: 'taken', drafts: added } : { kind: 'refused', text: `${room.name}的門窗已經有 ${maxOpenings} 筆` }
  }
  return {
    kind: 'ask',
    text: `${room.name}已經有${own.map(openingText).join('、')}，照片上的${label}是 ${cm}`,
    keep: '不帶入',
    choices: [...(added ? [{ label: `另外加一扇${openingLabels[kind]}`, drafts: added }] : []), ...own.map((opening) => ({ label: `${openingText(opening)} 改成 ${openingText({ ...opening, [side]: cm })}`, drafts: filled(opening.key) }))],
  }
}

export function takeSize(drafts: MeasurementDraft[], space: string, measured: Measured): Take {
  const target = targetOf(measured.label)
  if (!target) {
    return { kind: 'refused', text: '先選這是哪一邊' }
  }
  if (target.side === 'height' && measured.lengthCm > maxHeightCm) {
    return { kind: 'refused', text: `${measured.label}最多 ${maxHeightCm} 公分` }
  }
  if (isTaken(drafts, space, measured)) {
    return { kind: 'same' }
  }
  const found = drafts.find(sameName(space))
  const room = found ?? nextMeasurement(drafts, space.trim())
  const put = (next: MeasurementDraft) => (found ? drafts.map((draft) => (draft === found ? next : draft)) : [...drafts, next])
  return 'opening' in target ? takeOpeningSide(room, target.opening, target.side, measured, put) : takeRoomSide(room, target.side, measured, put)
}

export type Question = { text: string; choices: TakeChoice[]; keep: string; line: Measured; rest: Measured[] }

export type Filling = { drafts: MeasurementDraft[]; filled: Measured[]; question: Question | null }

export function fillRoom(drafts: MeasurementDraft[], space: string, lines: Measured[], filled: Measured[] = []): Filling {
  let now = drafts
  const done = [...filled]
  for (const [index, line] of lines.entries()) {
    const taken = takeSize(now, space, line)
    if (taken.kind === 'taken') {
      now = taken.drafts
      done.push(line)
    } else if (taken.kind !== 'same') {
      const { choices, keep } = taken.kind === 'ask' ? taken : { choices: [], keep: '不帶入' }
      return { drafts: now, filled: done, question: { text: taken.text, choices, keep, line, rest: lines.slice(index + 1) } }
    }
  }
  return { drafts: now, filled: done, question: null }
}

export type FilledRoom = { space: string; lines: Measured[] }

export function fillBlanks(drafts: MeasurementDraft[], photos: FilledRoom[]): { drafts: MeasurementDraft[]; rooms: FilledRoom[] } {
  let now = drafts
  const rooms = new Map<string, Measured[]>()
  for (const { space, lines } of photos.filter((photo) => photo.space.trim())) {
    for (const line of lines.filter(canTake)) {
      const taken = takeSize(now, space, line)
      if (taken.kind === 'taken') {
        now = taken.drafts
        rooms.set(space, [...(rooms.get(space) ?? []), line])
      }
    }
  }
  return { drafts: now, rooms: [...rooms].map(([space, lines]) => ({ space, lines })) }
}

export function filledText(rooms: FilledRoom[]): string {
  return rooms.map(({ space, lines }) => `${space} ${lines.map(({ label, lengthCm }) => `${label} ${lengthCm}`).join('、')}`).join('；')
}
