import type { Case } from '../../api/types.ts'
import CaseBeforeAfter from './CaseBeforeAfter.tsx'
import CaseClosingPack from './CaseClosingPack.tsx'
import CaseFeedback from './CaseFeedback.tsx'
import CaseHandover from './CaseHandover.tsx'
import CasePortfolio from './CasePortfolio.tsx'
import PunchTab from './PunchTab.tsx'

type Props = { caseData: Case; onChanged: () => void }

function PunchPanel({ caseData, onChanged }: Props) {
  return (
    <>
      <PunchTab caseData={caseData} onChanged={onChanged} />
      <CaseHandover caseData={caseData} />
      <CaseClosingPack caseData={caseData} />
      <CaseFeedback caseData={caseData} />
      <CaseBeforeAfter caseData={caseData} />
      {caseData.acceptedAt && <CasePortfolio caseId={caseData.id} />}
    </>
  )
}

export default PunchPanel
