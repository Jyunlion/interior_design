import { useEffect, useState } from 'react'
import { api } from '../../api/client.ts'
import type { FinishChange } from '../../api/types.ts'
import FinishChangeList from '../FinishChangeList.tsx'

function CaseFinishChanges({ caseId, finishOn }: { caseId: number; finishOn: string }) {
  const [changes, setChanges] = useState<FinishChange[]>([])

  useEffect(() => {
    api
      .listFinishChanges(caseId)
      .then(setChanges)
      .catch(() => setChanges([]))
  }, [caseId, finishOn])

  if (changes.length === 0) {
    return null
  }
  return (
    <details className="stack">
      <summary>工期調整過 {changes.length} 次</summary>
      <FinishChangeList changes={changes} />
    </details>
  )
}

export default CaseFinishChanges
