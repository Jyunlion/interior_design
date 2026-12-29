import { Suspense, useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import type { Case, FinishChange } from '../../api/types.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import { casePageApi } from '../../api/casePage.ts'

const FinishChangeDetails = lazyPage(() => import('./FinishChangeDetails.tsx'))

function CaseFinishChanges({ caseData }: { caseData: Case }) {
  const [changes, setChanges] = useState<FinishChange[]>([])
  const location = useLocation()
  const justSaved = (location.state as { finishChangeSaved?: boolean } | null)?.finishChangeSaved === true

  useEffect(() => {
    casePageApi
      .listFinishChanges(caseData.id)
      .then(setChanges)
      .catch(() => setChanges([]))
  }, [caseData.id, caseData.finishOn])

  if (changes.length === 0) {
    return null
  }
  return (
    <Suspense fallback={null}>
      <FinishChangeDetails caseData={caseData} changes={changes} justSaved={justSaved} />
    </Suspense>
  )
}

export default CaseFinishChanges
