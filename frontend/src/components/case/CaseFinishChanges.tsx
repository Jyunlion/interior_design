import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import type { Case, FinishChange } from '../../api/types.ts'
import { latestFinishChange } from '../../lib/finishNotice.ts'
import FinishChangeList from '../FinishChangeList.tsx'
import FinishChangeNotice from './FinishChangeNotice.tsx'
import { casePageApi } from '../../api/casePage.ts'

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
  const latest = latestFinishChange(changes)
  return (
    <>
      {justSaved && latest && (
        <section className="notice stack" aria-label="完工日已調整">
          <p>預計完工日已調整，要不要跟業主說明一下？</p>
          <FinishChangeNotice caseData={caseData} change={latest} />
        </section>
      )}
      <details className="stack">
        <summary>工期調整過 {changes.length} 次</summary>
        <FinishChangeList changes={changes} />
        {!justSaved && latest && <FinishChangeNotice caseData={caseData} change={latest} />}
      </details>
    </>
  )
}

export default CaseFinishChanges
