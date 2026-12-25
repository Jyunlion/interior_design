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

export type Take = { kind: 'taken'; drafts: MeasurementDraft[] } | { kind: 'same' } | { kind: 'refused'; text: string } | { kind: 'ask'; text: string; choices: TakeChoice[] }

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
  return now === '' ? { kind: 'taken', drafts } : { kind: 'ask', text: `${room.name}的${label}現在是 ${now} 公分`, choices: [{ label: `改成 ${cm}`, drafts }] }
}

function takeOpeningSide(room: MeasurementDraft, kind: OpeningKind, side: 'width' | 'height', { lengthCm }: Measured, put: (room: MeasurementDraft) => MeasurementDraft[]): Take {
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
    text: `${room.name}已經有${own.map(openingText).join('、')}`,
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
