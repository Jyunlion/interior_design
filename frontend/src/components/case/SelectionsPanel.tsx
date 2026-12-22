import { useEffect, useState } from 'react'
import type { Case } from '../../api/types.ts'
import { materialOrdersAnchor } from '../../lib/materialOrders.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import CaseClientItems from './CaseClientItems.tsx'
import CaseMaterialOrders from './CaseMaterialOrders.tsx'
import SelectionsTab from './SelectionsTab.tsx'
import SelectionsToOrder from './SelectionsToOrder.tsx'

type Props = { caseData: Case; onChanged: () => void }

function SelectionsPanel({ caseData, onChanged }: Props) {
  const [selectionsVersion, setSelectionsVersion] = useState(0)
  const [ordersVersion, setOrdersVersion] = useState(0)

  useEffect(() => {
    const orders = ordersVersion > 0 ? document.getElementById(materialOrdersAnchor) : null
    return orders ? revealWhenSettled(orders) : undefined
  }, [ordersVersion])

  function selectionsChanged() {
    setSelectionsVersion((version) => version + 1)
    onChanged()
  }

  function ordersCreated(ordered: boolean) {
    if (ordered) {
      setOrdersVersion((version) => version + 1)
    }
    onChanged()
  }

  return (
    <>
      {!caseData.archivedAt && <SelectionsToOrder caseId={caseData.id} refresh={selectionsVersion} onChanged={ordersCreated} />}
      <SelectionsTab caseData={caseData} onChanged={selectionsChanged} />
      {!caseData.archivedAt && <CaseClientItems caseData={caseData} onChanged={onChanged} />}
      {!caseData.archivedAt && <CaseMaterialOrders caseData={caseData} refresh={ordersVersion} onChanged={selectionsChanged} />}
    </>
  )
}

export default SelectionsPanel
