import type { Case } from '../../api/types.ts'
import CaseClientItems from './CaseClientItems.tsx'
import CaseMaterialOrders from './CaseMaterialOrders.tsx'
import SelectionsTab from './SelectionsTab.tsx'

type Props = { caseData: Case; onChanged: () => void }

function SelectionsPanel({ caseData, onChanged }: Props) {
  return (
    <>
      <SelectionsTab caseData={caseData} onChanged={onChanged} />
      {!caseData.archivedAt && <CaseClientItems caseData={caseData} onChanged={onChanged} />}
      {!caseData.archivedAt && <CaseMaterialOrders caseData={caseData} onChanged={onChanged} />}
    </>
  )
}

export default SelectionsPanel
