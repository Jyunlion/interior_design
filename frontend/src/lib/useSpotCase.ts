import { useNavigate, useLocation, useParams } from 'react-router'
import { type CaseSpots, photoSpotsApi } from '../api/photoSpots.ts'
import { leaveQuietly } from './leaving.ts'
import { useLoaded, type Loaded } from './useLoaded.ts'

export function useSpotCase(): Loaded<CaseSpots> & { caseId: number; spotId: number | null } {
  const { caseId, spotId } = useParams()
  const id = Number(caseId)
  const loaded = useLoaded(`photo-spots:${id}`, () => photoSpotsApi.open(id))
  return { ...loaded, caseId: id, spotId: spotId === undefined ? null : Number(spotId) }
}

export function siteTabPath(caseId: number): string {
  return `/cases/${caseId}?tab=logs`
}

export function useGoBack(fallback: string) {
  const navigate = useNavigate()
  const { key } = useLocation()
  const go = () => void (key === 'default' ? navigate(fallback, { replace: true }) : navigate(-1))
  return { ask: go, leave: () => leaveQuietly(go) }
}
