import type { Measurement } from '../api/types.ts'
import { clearLocalMeasurements, loadLocalMeasurements, saveLocalMeasurements } from './localDrafts.ts'
import { matchesSaved, measurementDrafts, type MeasurementDraft, measurementsBasis, parseMeasurements } from './measurements.ts'
import { isOnline } from './network.ts'
import { casePageApi } from '../api/casePage.ts'
import { casesApi } from '../api/cases.ts'

export type RoomsNow = { saved: Measurement[]; drafts: MeasurementDraft[]; typed: boolean }

export async function readRooms(caseId: number): Promise<RoomsNow | null> {
  const saved = await casePageApi.listMeasurements(caseId)
  const local = loadLocalMeasurements(caseId)
  if (!local || matchesSaved(local.drafts, saved)) {
    return { saved, drafts: measurementDrafts(saved), typed: false }
  }
  return local.basis === measurementsBasis(saved) ? { saved, drafts: local.drafts, typed: true } : null
}

export async function writeRooms(caseId: number, { saved, typed }: RoomsNow, drafts: MeasurementDraft[]): Promise<RoomsNow> {
  const parsed = parseMeasurements(drafts)
  if (!typed && isOnline() && 'items' in parsed) {
    try {
      const stored = await casesApi.replaceMeasurements(caseId, parsed.items)
      clearLocalMeasurements(caseId)
      return { saved: stored, drafts: measurementDrafts(stored), typed: false }
    } catch {
      saveLocalMeasurements(caseId, saved, drafts)
      return { saved, drafts, typed: true }
    }
  }
  if (matchesSaved(drafts, saved)) {
    clearLocalMeasurements(caseId)
    return { saved, drafts, typed: false }
  }
  saveLocalMeasurements(caseId, saved, drafts)
  return { saved, drafts, typed: true }
}
