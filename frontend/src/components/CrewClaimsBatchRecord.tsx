import { useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { CrewContactClaim } from '../api/types.ts'
import { crewClaimsBatchReply, crewClaimsTotal } from '../lib/crewClaims.ts'
import { claimExpectedPayHint, expectedPayOnError } from '../lib/expenses.ts'
import { formatMoney, todayInTaipei } from '../lib/format.ts'
import ErrorText from './ErrorText.tsx'
import ExpectedPayOnField from './ExpectedPayOnField.tsx'
import Money from './Money.tsx'
import PaidOnField from './PaidOnField.tsx'
import ShareActions from './ShareActions.tsx'

type Props = {
  contactId: number
  name: string
  claims: CrewContactClaim[]
  statementToken: string
  onChanged: () => void
}

type Recorded = { claims: CrewContactClaim[]; paidOn: string | null; expectedPayOn: string }

function CrewClaimsBatchRecord({ contactId, name, claims, statementToken, onChanged }: Props) {
  const [confirming, setConfirming] = useState(false)
  const [paid, setPaid] = useState(false)
  const [paidOn, setPaidOn] = useState(todayInTaipei())
  const [expectedPayOn, setExpectedPayOn] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [recorded, setRecorded] = useState<Recorded | null>(null)
  const pending = claims.filter((claim) => claim.status === 'pending')

  if (recorded) {
    return (
      <div className="card stack" role="status" aria-label="全部記成支出完成">
        <p>
          已把 {recorded.claims.length} 筆請款記成支出
          {recorded.paidOn ? '並標已付款' : ''}，合計 {formatMoney(crewClaimsTotal(recorded.claims))}。
        </p>
        {!statementToken && <p className="hint">還沒產生對帳連結，訊息不會附連結；可以在下方「師傅對帳單」產生後再傳。</p>}
        <ShareActions
          token={statementToken || undefined}
          message={crewClaimsBatchReply(
            name,
            recorded.claims,
            recorded.paidOn ? { paidOn: recorded.paidOn } : null,
            Boolean(statementToken),
            recorded.expectedPayOn,
          )}
          title="傳 LINE 告訴師傅"
          previewLabel="預覽對帳單"
        />
        <button type="button" className="button button--quiet button--small" onClick={() => setRecorded(null)}>
          完成
        </button>
      </div>
    )
  }
  if (pending.length < 2) {
    return null
  }
  const total = crewClaimsTotal(pending)

  async function submit() {
    if (paid && (!paidOn || paidOn > todayInTaipei())) {
      setError('付款日不能晚於今天')
      return
    }
    const expectedError = paid ? '' : expectedPayOnError(expectedPayOn, todayInTaipei())
    if (expectedError) {
      setError(expectedError)
      return
    }
    setBusy(true)
    try {
      await api.recordCrewContactClaims(contactId, {
        claimIds: pending.map((claim) => claim.id),
        paid,
        paidOn: paid ? paidOn : '',
        expectedPayOn: paid ? '' : expectedPayOn,
      })
      setRecorded({ claims: pending, paidOn: paid ? paidOn : null, expectedPayOn: paid ? '' : expectedPayOn })
      setConfirming(false)
      setError('')
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
      onChanged()
    } finally {
      setBusy(false)
    }
  }

  if (!confirming) {
    return (
      <button type="button" className="button button--primary button--block" onClick={() => setConfirming(true)}>
        全部記成支出（{pending.length} 筆・{formatMoney(total)}）
      </button>
    )
  }
  return (
    <div className="card stack" aria-label="全部記成支出">
      <h3 className="section-title">全部記成支出</h3>
      <ul className="group">
        {pending.map((claim) => (
          <li key={claim.id} className="group__item">
            <div className="row">
              <span className="group__main">
                <span className="group__title">{claim.caseName}</span>
                <span className="muted">{[claim.trade, claim.description].filter(Boolean).join('・')}</span>
              </span>
              <Money amount={claim.amount} />
            </div>
          </li>
        ))}
        <li className="group__item">
          <div className="row">
            <span className="group__title">合計</span>
            <Money amount={total} className="group__title" />
          </div>
        </li>
      </ul>
      <label className="checkbox">
        <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
        已付款（這幾筆都已經匯給師傅）
      </label>
      {paid ? <PaidOnField value={paidOn} onChange={setPaidOn} /> : <ExpectedPayOnField value={expectedPayOn} spentOn={todayInTaipei()} onChange={setExpectedPayOn} hint={claimExpectedPayHint} />}
      <p className="hint">
        每筆記成各案一筆{paid ? '已付款' : '未付款'}
        支出，日期是今天，金額、工種、付款對象和備註照師傅請款，單據照片一起帶過去。要改金額的請用單筆「記成支出」。
      </p>
      <ErrorText message={error} />
      <div className="button-row">
        <button type="button" className="button button--primary button--small" disabled={busy} onClick={submit}>
          確定記成 {pending.length} 筆支出
        </button>
        <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => setConfirming(false)}>
          取消
        </button>
      </div>
    </div>
  )
}

export default CrewClaimsBatchRecord
