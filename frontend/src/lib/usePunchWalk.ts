import { useParams } from 'react-router'
import { punchWalkApi, type PunchWalk } from '../api/punchWalk.ts'
import { punchDrafts } from './punchWalk.ts'
import type { QuickDraft } from './quickDrafts.ts'
import { useWhenRecorded } from './recorded.ts'
import { type Loaded, useLoaded } from './useLoaded.ts'
import { useUnsavedDrafts } from './useUnsavedDrafts.ts'

export const punchTabPath = (caseId: number) => `/cases/${caseId}?tab=punch`
export const walkPath = (caseId: number, room = '') => `/cases/${caseId}/walk${room && `?room=${encodeURIComponent(room)}`}`

export type OpenWalk = PunchWalk & { drafts: QuickDraft[] }

export function usePunchWalk(): { load: Loaded<PunchWalk>; walk: OpenWalk | null; caseId: number } {
  const caseId = Number(useParams().caseId)
  const load = useLoaded(`punch-walk:${caseId}`, () => punchWalkApi.open(caseId))
  useWhenRecorded(caseId, load.reload)
  const drafts = punchDrafts(useUnsavedDrafts(), caseId)
  return { load, walk: load.value && { ...load.value, drafts }, caseId }
}
