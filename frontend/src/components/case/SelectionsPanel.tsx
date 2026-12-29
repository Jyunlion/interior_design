import { Suspense, useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import type { Case, MaterialOrder, SelectionOrders } from '../../api/types.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import CaseMaterialOrders from './CaseMaterialOrders.tsx'
import SelectionsTab from './SelectionsTab.tsx'
import SelectionsToOrder from './SelectionsToOrder.tsx'
import { lazyPage } from '../../lib/lazyPage.ts'
import { materialOrdersAnchor, selectionOrdersAnchor } from '../../lib/casePlaces.ts'

const CaseClientItems = lazyPage(() => import('./CaseClientItems.tsx'))

type Props = { caseData: Case; onChanged: () => void }

function SelectionsPanel({ caseData, onChanged }: Props) {
  const [selectionsVersion, setSelectionsVersion] = useState(0)
  const [ordersVersion, setOrdersVersion] = useState(0)
  const [orders, setOrders] = useState<MaterialOrder[]>()
  const [toOrder, setToOrder] = useState<SelectionOrders | null>(null)
  const [asked, setAsked] = useState<boolean | null>(null)
  const targeted = useLocation().hash === `#${selectionOrdersAnchor}`
  const ordering = (asked ?? targeted) && (toOrder?.toOrder.length ?? 0) > 0

  useEffect(() => {
    const section = ordersVersion > 0 ? document.getElementById(materialOrdersAnchor) : null
    return section ? revealWhenSettled(section) : undefined
  }, [ordersVersion])

  function selectionsChanged() {
    setSelectionsVersion((version) => version + 1)
    onChanged()
  }

  function toOrderLoaded(next: SelectionOrders) {
    setToOrder(next)
    if (next.toOrder.length === 0) {
      setAsked(false)
    }
  }

  function ordersCreated(ordered: boolean) {
    if (ordered) {
      setAsked(false)
      setOrdersVersion((version) => version + 1)
    }
    onChanged()
  }

  if (caseData.archivedAt) {
    return <SelectionsTab caseData={caseData} onChanged={selectionsChanged} />
  }
  return (
    <SelectionsTab
      caseData={caseData}
      onChanged={selectionsChanged}
      orders={orders}
      toOrder={toOrder}
      ordering={ordering}
      onOrder={() => setAsked(true)}
      orderPanel={<SelectionsToOrder caseId={caseData.id} refresh={selectionsVersion} open={ordering} onClose={() => setAsked(false)} onLoaded={toOrderLoaded} onChanged={ordersCreated} />}
    >
      <CaseMaterialOrders caseData={caseData} refresh={ordersVersion} onLoaded={setOrders} onChanged={selectionsChanged} />
      <Suspense fallback={null}>
        <CaseClientItems caseData={caseData} onChanged={onChanged} />
      </Suspense>
    </SelectionsTab>
  )
}

export default SelectionsPanel
