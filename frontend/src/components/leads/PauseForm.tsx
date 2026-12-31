import { useState } from 'react'
import type { Lead } from '../../api/types.ts'
import { leadTitle } from '../../lib/leads.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { unpaidMoney } from '../../lib/unpaidMoney.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import UnpaidMoneyNotice from '../case/UnpaidMoneyNotice.tsx'
import ErrorText from '../ErrorText.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { leadApi } from '../../api/leads.ts'
import { errorMessage } from '../../api/request.ts'
import SeenBy from '../SeenBy.tsx'

function PauseForm({ lead, onPaused, onCancel }: { lead: Lead; onPaused: () => void; onCancel: () => void }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const payments = useLoaded(lead.kind === 'case' ? String(lead.id) : null, () => casePageApi.listPayments(lead.id))
  const unpaid = payments.value && unpaidMoney(payments.value, 0)

  async function store(): Promise<boolean> {
    setBusy(true)
    try {
      await leadApi.pause(lead.kind, lead.id, reason.trim())
      onPaused()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
      return false
    }
  }

  const { form, submit } = useKeepTyping({ value: reason, what: `${leadTitle(lead)}暫不進行的原因`, save: store })

  return (
    <form ref={form} className="stack" onSubmit={submit} aria-label={`暫不進行：${leadTitle(lead)}`}>
      <label className="field">
        <span>
          原因（選填）
          <SeenBy who="me" />
        </span>
        <input className="input" value={reason} maxLength={100} placeholder="例：預算不夠、先緩一緩" onChange={(e) => setReason(e.target.value)} />
      </label>
      {lead.kind === 'case' && <p className="hint">案件會移到「已封存案件」，隨時可以恢復。</p>}
      {unpaid && unpaid.asked + unpaid.notAsked > 0 && <UnpaidMoneyNotice caseId={lead.id} unpaid={unpaid} />}
      <ErrorText message={error || payments.error} />
      <div className="button-row">
        <button type="submit" className="button button--secondary button--small" disabled={busy}>
          確定暫不進行
        </button>
        <button type="button" className="button button--quiet button--small" onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  )
}

export default PauseForm
