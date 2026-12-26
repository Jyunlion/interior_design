import { useCallback, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import type { LaborReceiptDesk } from '../api/types.ts'
import { laborReceiptsApi } from '../api/laborReceipts.ts'
import LaborReceiptForm from '../components/labor/LaborReceiptForm.tsx'
import SavedLaborReceipt from '../components/labor/SavedLaborReceipt.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { laborReceiptPath } from '../lib/laborReceipts.ts'
import { leaveQuietly } from '../lib/leaving.ts'
import { usePageTitle } from '../lib/pageTitle.ts'
import { useGuardedClose } from '../lib/unsavedEdits.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { usePrintPage } from '../lib/usePrintPage.ts'
import '../styles/site-wall.css'
import '../styles/labor-receipt.css'

const title = '勞務報酬單'

type Arrival = { from?: string; print?: boolean } | null

function LaborReceiptPage() {
  const { receiptId = '' } = useParams()
  const [params] = useSearchParams()
  const arrival = useLocation().state as Arrival
  const navigate = useNavigate()
  const id = Number(receiptId) || 0
  const expenseId = Number(params.get('expense')) || 0
  const load = useLoaded(id ? `labor-receipt:${id}` : `labor-receipt-of:${expenseId}`, () => (id ? laborReceiptsApi.get(id) : laborReceiptsApi.draft(expenseId)))
  const [editing, setEditing] = useState(false)
  const [printEdited, setPrintEdited] = useState(false)
  const page = useRef<HTMLElement>(null)
  const stopEditing = useGuardedClose(page, () => setEditing(false))
  const from = arrival?.from ?? '/money/payees'
  const desk = load.value
  const receipt = desk?.receipt ?? null
  const already = desk?.choices.find((choice) => choice.expenseId === expenseId)?.laborReceipt?.id

  usePageTitle([title, receipt?.name ?? desk?.name].filter(Boolean).join(' '))
  usePrintPage('@page { size: A4 portrait; margin: 12mm; }')

  const printed = useCallback(() => {
    setPrintEdited(false)
    if (arrival?.print) {
      void navigate(laborReceiptPath(id), { replace: true, state: { from } })
    }
  }, [arrival?.print, from, id, navigate])

  function created(made: LaborReceiptDesk, print: boolean) {
    const { receipt: saved } = made
    if (print && saved) {
      leaveQuietly(() => void navigate(laborReceiptPath(saved.id), { replace: true, state: { from, print } }))
    }
  }

  function edited(changed: LaborReceiptDesk, print: boolean) {
    load.set(changed)
    setEditing(false)
    setPrintEdited(print)
  }

  if (!desk) {
    return (
      <main className="page">
        <PageHeader title={title} backTo={from} />
        {load.missing && <p className="empty">這張勞務報酬單不在了，可能已經刪除。</p>}
        {!load.missing && (load.phase === 'failed' ? <LoadRetryNotice text={`勞務報酬單沒載入。${load.error}`} onRetry={load.reload} /> : <p className="muted">載入中…</p>)}
      </main>
    )
  }
  if (!receipt && already) {
    return <Navigate replace to={laborReceiptPath(already)} state={{ from }} />
  }
  const starting = !receipt && desk.choices.length > 0
  return (
    <main ref={page} className="page page--wide page--with-bar desk wall-page">
      <PageHeader title={receipt || !starting ? title : `開${title}`} backTo={from} />
      {!receipt && !starting && <p className="empty">這筆付款有發票了，不用開勞務報酬單。</p>}
      {starting && <LaborReceiptForm desk={desk} startExpense={expenseId} onSave={laborReceiptsApi.create} onSaved={created} />}
      {receipt && editing && <LaborReceiptForm desk={desk} startExpense={0} onSave={(input) => laborReceiptsApi.update(receipt.id, input)} onSaved={edited} onCancel={stopEditing} />}
      {receipt && !editing && (
        <SavedLaborReceipt
          desk={desk}
          receipt={receipt}
          printFirst={printEdited || arrival?.print === true}
          onPrinted={printed}
          onChange={load.set}
          onEdit={() => setEditing(true)}
          onDeleted={() => void navigate(from, { replace: true })}
        />
      )}
    </main>
  )
}

export default LaborReceiptPage
