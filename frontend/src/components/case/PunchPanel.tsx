import { useState } from 'react'
import type { Case, CaseHandover as CaseHandoverData } from '../../api/types.ts'
import CaseBeforeAfter from './CaseBeforeAfter.tsx'
import CaseClosingPack from './CaseClosingPack.tsx'
import CaseFeedback from './CaseFeedback.tsx'
import CaseHandover from './CaseHandover.tsx'
import CasePortfolio from './CasePortfolio.tsx'
import PunchTab from './PunchTab.tsx'

type Props = { caseData: Case; onChanged: () => void }

function PunchPanel({ caseData, onChanged }: Props) {
  const [handover, setHandover] = useState<CaseHandoverData | null>(null)
  return (
    <>
      <PunchTab caseData={caseData} onChanged={onChanged} handover={handover}>
        {(place) => <CaseHandover caseData={caseData} {...place} onLoaded={setHandover} />}
      </PunchTab>
      <CaseClosingPack caseData={caseData} />
      <CaseFeedback caseData={caseData} />
      <CaseBeforeAfter caseData={caseData} />
      {caseData.acceptedAt && <CasePortfolio caseId={caseData.id} />}
    </>
  )
}

export default PunchPanel
