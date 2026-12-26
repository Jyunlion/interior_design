import { useState } from 'react'
import { casePageApi } from '../api/casePage.ts'
import { errorMessage } from '../api/request.ts'
import type { DrawingSet } from '../api/types.ts'
import { useFreshLoad } from './useFreshLoad.ts'

export type LoadedDrawingSet = { set: DrawingSet | null; error: string; show: (set: DrawingSet) => void; reload: () => void }

export function useDrawingSet(caseId: number): LoadedDrawingSet {
  const [set, setSet] = useState<DrawingSet | null>(null)
  const [error, setError] = useState('')
  const { load } = useFreshLoad(
    caseId,
    () => casePageApi.drawingSet(caseId),
    (loaded) => {
      setSet(loaded)
      setError('')
    },
    (failure) => setError(errorMessage(failure)),
  )
  return { set, error, show: setSet, reload: () => void load() }
}
