import type { Case, FinishChange } from '../../api/types.ts'
import { latestFinishChange } from '../../lib/finishNotice.ts'
import FinishChangeList from '../FinishChangeList.tsx'
import FinishChangeNotice from './FinishChangeNotice.tsx'

type Props = { caseData: Case; changes: FinishChange[]; justSaved: boolean }

function FinishChangeDetails({ caseData, changes, justSaved }: Props) {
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

export default FinishChangeDetails
