import { useEffect, useState } from 'react'
import { crewPricesApi } from '../../api/crewPrices.ts'
import { errorMessage } from '../../api/request.ts'
import type { CaseCrewPrices } from '../../api/types.ts'
import { parseQuantity } from '../../lib/format.ts'
import { orderLines, pasteInput, requestToJoin, targetsInOrder, type PastedDecision } from '../../lib/pastedCrewQuote.ts'
import type { LineForm, WorkOrderForm } from '../../lib/workOrders.ts'
import ErrorText from '../ErrorText.tsx'
import PasteCrewQuote, { type PasteSetup } from './PasteCrewQuote.tsx'

export type OrderFields = Pick<WorkOrderForm, 'lines' | 'mode' | 'lumpSum' | 'withMaterials'>

type Props = { caseId: number; trade: string; crewName: string; lines: LineForm[]; onSaved: (fields: OrderFields, remark: string) => void; onClose: () => void }

const actions = [{ label: '帶進發包單', bring: true }]

function PasteIntoOrder({ caseId, trade, crewName, lines, onSaved, onClose }: Props) {
  const [prices, setPrices] = useState<CaseCrewPrices | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    crewPricesApi.list(caseId).then(setPrices, (failure) => setError(errorMessage(failure)))
  }, [caseId])

  if (!prices) {
    return error ? <ErrorText message={error} /> : <p className="hint">讀取這案問過的價錢…</p>
  }

  function setupFor(chosen: string): PasteSetup {
    const request = requestToJoin(prices?.requests ?? [], chosen)
    const targets = targetsInOrder(request, lines.map(({ key, name, space, unit, quantity, deduction }) => ({ key, name, space, unit, quantityMilli: deduction ? 0 : (parseQuantity(quantity) ?? 0) })))
    return { request, targets, withoutQuantity: 0 }
  }

  async function save(decision: PastedDecision, { request }: PasteSetup) {
    await crewPricesApi.paste(caseId, pasteInput(decision, request, prices?.location ?? ''))
    const lump = decision.basis === 'total'
    onSaved({ lines: orderLines(lines, decision), mode: lump ? 'lump' : 'unit', lumpSum: lump ? String(decision.lumpSum) : '', withMaterials: decision.withMaterials }, decision.read.remark)
  }

  return <PasteCrewQuote trades={[trade]} trade={trade} contacts={[]} crewName={crewName} place="發包單" setupFor={setupFor} actions={actions} onSave={save} onClose={onClose} />
}

export default PasteIntoOrder
