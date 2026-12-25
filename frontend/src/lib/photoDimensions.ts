import type { CasePhotoDimensions, DimensionLine, PhotoDimensions } from '../api/types.ts'
import type { Point } from './dimensionLines.ts'
import type { QuickDraft } from './quickDrafts.ts'
import { randomKey } from './randomKey.ts'
import { readSize, type SizeRule } from './sizeCheck.ts'

export type MeasureDraft = { photoIds: number[]; space: string; lines: DimensionLine[]; removed: string[]; measurePhoto: boolean }

export type Drawing = { space: string; lines: DimensionLine[] }

export type WaitingPhoto = Drawing & { draftId: string; refused: string }

export const dimensionRule: SizeRule = { label: '長度', usual: [5, 1200], allowed: [1, 10000], whole: true }

export const dimensionLabels = ['長', '寬', '天花高', '窗寬', '窗高', '門寬', '門高', '樑下'] as const

export const maxLines = 30

const rounded = (share: number) => Math.round(Math.min(Math.max(share, 0), 1) * 10000) / 10000

export function newLine(from: Point, to: Point): DimensionLine {
  return { id: randomKey(), fromX: rounded(from.x), fromY: rounded(from.y), toX: rounded(to.x), toY: rounded(to.y), lengthCm: 0, label: '' }
}

export type LineEnd = 'from' | 'to'

export function movedEnd(line: DimensionLine, end: LineEnd, { x, y }: Point): DimensionLine {
  return end === 'from' ? { ...line, fromX: rounded(x), fromY: rounded(y) } : { ...line, toX: rounded(x), toY: rounded(y) }
}

export function endOf(line: DimensionLine, end: LineEnd): Point {
  return end === 'from' ? { x: line.fromX, y: line.fromY } : { x: line.toX, y: line.toY }
}

export function movedLine(line: DimensionLine, by: Point): DimensionLine {
  const x = Math.min(Math.max(by.x, -Math.min(line.fromX, line.toX)), 1 - Math.max(line.fromX, line.toX))
  const y = Math.min(Math.max(by.y, -Math.min(line.fromY, line.toY)), 1 - Math.max(line.fromY, line.toY))
  return { ...line, fromX: rounded(line.fromX + x), toX: rounded(line.toX + x), fromY: rounded(line.fromY + y), toY: rounded(line.toY + y) }
}

function storable(line: DimensionLine): DimensionLine {
  const { cm, unusable } = readSize(String(line.lengthCm), dimensionRule)
  return { ...line, label: line.label.trim(), lengthCm: cm === null || unusable ? 0 : cm }
}

const sameLine = (a: DimensionLine, b: DimensionLine) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort())

export function changesFrom(before: DimensionLine[], { space, lines }: Drawing): Pick<MeasureDraft, 'space' | 'lines' | 'removed'> {
  const kept = lines.map(storable)
  return {
    space,
    lines: kept.filter((line) => !before.some((other) => sameLine(line, other))),
    removed: before.filter(({ id }) => !lines.some((line) => line.id === id)).map(({ id }) => id),
  }
}

export function withChanges(before: DimensionLine[], { lines, removed }: Pick<MeasureDraft, 'lines' | 'removed'>): DimensionLine[] {
  const changed = new Map(lines.map((line) => [line.id, line]))
  const kept = before.filter(({ id }) => !removed.includes(id)).map((line) => changed.get(line.id) ?? line)
  return [...kept, ...lines.filter(({ id }) => !before.some((line) => line.id === id))]
}

export function measureDrafts(drafts: QuickDraft[], caseId: number): QuickDraft[] {
  return drafts.filter(({ kind, caseId: of, value }) => kind === 'measure' && of === caseId && value !== null).sort((a, b) => Number(a.id) - Number(b.id))
}

export function withWaiting(found: CasePhotoDimensions | null, drafts: QuickDraft[]): { photos: PhotoDimensions[]; waiting: WaitingPhoto[] } {
  const photos = new Map((found?.photos ?? []).map((photo) => [photo.photoId, photo]))
  const waiting: WaitingPhoto[] = []
  for (const { id, value, refused } of drafts) {
    const draft = value as MeasureDraft
    const [photoId] = draft.photoIds
    if (photoId === undefined) {
      waiting.push({ draftId: id, space: draft.space, lines: draft.lines, refused })
    } else {
      const before = photos.get(photoId)
      photos.set(photoId, { photoId, space: draft.space, lines: withChanges(before?.lines ?? [], draft), measurePhoto: before?.measurePhoto || draft.measurePhoto })
    }
  }
  return { photos: [...photos.values()].filter(({ lines, measurePhoto }) => measurePhoto || lines.length > 0), waiting }
}
