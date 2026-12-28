import { useEffect, useMemo, useState } from 'react'
import { pinsFinished } from '../api/plans.ts'
import type { CaseCrewAssignment, CaseDocument, CaseDrawingViews, DrawingReview } from '../api/types.ts'
import { groupDocuments, type DocumentGroup } from './documents.ts'
import { useFreshLoad } from './useFreshLoad.ts'
import { casePageApi } from '../api/casePage.ts'
import { errorMessage } from '../api/request.ts'

export type CaseDrawings = {
  documents: CaseDocument[]
  groups: DocumentGroup[]
  loaded: boolean
  crews: CaseCrewAssignment[]
  crewViews: CaseDrawingViews
  error: string
  reload: () => void
}

const noCrewViews: CaseDrawingViews = { crews: [], views: [] }

export function useCaseDrawings(caseId: number): CaseDrawings {
  const [documents, setDocuments] = useState<CaseDocument[] | null>(null)
  const [crews, setCrews] = useState<CaseCrewAssignment[]>([])
  const [crewViews, setCrewViews] = useState(noCrewViews)
  const [error, setError] = useState('')
  const showFailure = (failure: unknown) => setError(errorMessage(failure))
  const { load: loadDocuments } = useFreshLoad(
    caseId,
    () => casePageApi.listDocuments(caseId),
    (result) => {
      setDocuments(result)
      setError('')
    },
    showFailure,
  )
  const { load: loadCrewViews } = useFreshLoad(caseId, () => casePageApi.listDrawingViews(caseId), (result) => setCrewViews({ crews: result.crews ?? [], views: result.views ?? [] }), showFailure)
  const { load: loadCrews } = useFreshLoad(
    caseId,
    () => pinsFinished().then(() => casePageApi.listCaseSchedule(caseId)),
    setCrews,
    () => setCrews([]),
  )
  const groups = useMemo(() => groupDocuments(documents ?? []), [documents])

  return {
    documents: documents ?? [],
    groups,
    loaded: documents !== null,
    crews,
    crewViews,
    error,
    reload: () => {
      void loadDocuments()
      void loadCrewViews()
      void loadCrews()
    },
  }
}

export function useDrawingReviews(caseId: number): { reviews: DrawingReview[] | null; keepReview: (review: DrawingReview) => void; error: string } {
  const [reviews, setReviews] = useState<DrawingReview[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    casePageApi
      .listDrawingReviews(caseId)
      .then((result) => active && setReviews(result.enabled ? result.reviews : null))
      .catch((failure) => active && setError(errorMessage(failure)))
    return () => {
      active = false
    }
  }, [caseId])

  return {
    reviews,
    error,
    keepReview: (review) => setReviews((current) => [...(current ?? []).filter((other) => other.documentId !== review.documentId), review]),
  }
}
