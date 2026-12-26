import { todayInTaipei } from './format.ts'
import { type KeptRecord, keepRecord } from './keptRecord.ts'
import { load, store } from './localDrafts.ts'
import type { MeasureDraft } from './photoDimensions.ts'
import { shrinkPhoto } from './photoResize.ts'

export type TakenPhoto = { caseId: number; photo: File; space: string; record: Promise<KeptRecord> }

type LastSpace = { caseId: number; space: string; day: string }

const lastSpaceKey = 'measureSpace'

export function rememberMeasureSpace(caseId: number, space: string): void {
  if (space.trim()) {
    store(lastSpaceKey, { caseId, space, day: todayInTaipei() } satisfies LastSpace)
  }
}

export function lastMeasureSpace(caseId: number): string {
  const last = load<LastSpace>(lastSpaceKey, (value) => typeof value.caseId === 'number' && typeof value.space === 'string' && typeof value.day === 'string')
  return last?.caseId === caseId && last.day === todayInTaipei() ? last.space : ''
}

export async function keepMeasurePhoto(target: { id: number; name: string }, file: File, space: string): Promise<TakenPhoto> {
  const photo = await shrinkPhoto(file)
  const value: MeasureDraft = { photoIds: [], space, lines: [], removed: [], measurePhoto: true }
  return { caseId: target.id, photo, space, record: keepRecord('measure', target, value, [photo]) }
}

let handed: TakenPhoto | null = null

export async function handOverPhoto(target: { id: number; name: string }, file: File): Promise<void> {
  const next = await keepMeasurePhoto(target, file, lastMeasureSpace(target.id))
  void handed?.record.then((record) => (record.onPhone ? record.finish() : undefined))
  handed = next
}

export function takeHandedOver(caseId: number): TakenPhoto | null {
  const taken = handed?.caseId === caseId ? handed : null
  if (taken) {
    handed = null
  }
  return taken
}
