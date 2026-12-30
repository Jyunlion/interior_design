import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { CrewClaim } from '../../api/types.ts'
import { claimStanding } from '../../lib/claimPay.ts'
import { crewClaimReply, shortfallReasons } from '../../lib/crewClaimReply.ts'
import { claimPayee, parseClaimAmount } from '../../lib/crewClaims.ts'
import { claimExpectedPayHint, expectedPayOnError } from '../../lib/expenses.ts'
import { todayInTaipei, unbrokenMoney } from '../../lib/format.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import ActionBar from '../ActionBar.tsx'
import ClaimAmountChoice from '../ClaimAmountChoice.tsx'
import ClaimPay, { type CheckedClaim } from '../ClaimPay.tsx'
import ErrorText from '../ErrorText.tsx'
import ExpectedPayOnField from '../ExpectedPayOnField.tsx'
import MoneyReading from '../MoneyReading.tsx'
import PaidOnField from '../PaidOnField.tsx'
import ShareActions from '../ShareActions.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { crewsApi } from '../../api/crews.ts'
import { ApiError, errorMessage } from '../../api/request.ts'
import SeenBy from '../SeenBy.tsx'

const maxReason = 200

type Mode = 'idle' | 'record' | 'return'

export type ActionableClaim = CheckedClaim & Pick<CrewClaim, 'id' | 'description'>

const claimSubject = ({ trade, crewName, claimant }: ActionableClaim) => [trade, claimPayee({ crewName, claimant })].filter(Boolean).join('・')

type ResolveProps = { claim: ActionableClaim; inBar?: boolean; onDone: (updated: CrewClaim) => void; onCancel: () => void; onConflict: (message: string) => void }

function isConflict(failure: unknown): boolean {
  return failure instanceof ApiError && failure.status === 409
}

function FormButtons({ inBar = false, what, children }: { inBar?: boolean; what: string; children: ReactNode }) {
  return inBar ? (
    <ActionBar alone notice={<p className="claim-bar__what">{what}</p>}>
      {children}
    </ActionBar>
  ) : (
    <div className="button-row">{children}</div>
  )
}

function ShortfallReason({ value, onChange }: { value: string; onChange: (reason: string) => void }) {
  return (
    <div className="stack">
      <label className="field">
        <span>
          為什麼少記（選填）
          <SeenBy who="crew" />
        </span>
        <input className="input" value={value} maxLength={maxReason} onChange={(event) => onChange(event.target.value)} />
      </label>
      <div className="chip-row" role="group" aria-label="常用原因">
        {shortfallReasons.map((reason) => (
          <button key={reason} type="button" className={`chip-link${value === reason ? ' chip-link--active' : ''}`} aria-pressed={value === reason} onClick={() => onChange(value === reason ? '' : reason)}>
            {reason}
          </button>
        ))}
      </div>
    </div>
  )
}

function RecordForm({ claim, inBar, onDone, onCancel, onConflict }: ResolveProps) {
  const standing = claimStanding(claim)
  const asksTooMuch = standing !== null && standing.over > 0
  const [amount, setAmount] = useState(asksTooMuch ? '' : String(claim.amount))
  const [spentOn, setSpentOn] = useState(todayInTaipei())
  const [payee, setPayee] = useState(claimPayee(claim))
  const [note, setNote] = useState(claim.description)
  const [paid, setPaid] = useState(false)
  const [paidOn, setPaidOn] = useState(todayInTaipei())
  const [expectedPayOn, setExpectedPayOn] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const { form } = useKeepTyping({ value: [amount, spentOn, payee, note, paid, paidOn, expectedPayOn, reason], what: `${claim.trade}請款要記的支出` })
  const recording = parseClaimAmount(amount)
  const over = claimStanding(claim, recording ?? 0)?.over ?? 0
  const less = recording !== null && recording < claim.amount

  async function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseClaimAmount(amount)
    if (parsed === null) {
      setError(asksTooMuch && !amount.trim() ? '這筆超過議定的工錢，請先選要記多少' : '請輸入正確的金額（整數元）')
      return
    }
    if (paid && (!paidOn || paidOn > todayInTaipei())) {
      setError('付款日不能晚於今天')
      return
    }
    const expectedError = paid ? '' : expectedPayOnError(expectedPayOn, spentOn)
    if (expectedError) {
      setError(expectedError)
      return
    }
    setBusy(true)
    try {
      onDone(await crewsApi.recordCrewClaim(claim.id, { amount: parsed, spentOn, payee: payee.trim(), note: note.trim(), paid, paidOn: paid ? paidOn : '', expectedPayOn: paid ? '' : expectedPayOn, adjustReason: less ? reason.trim() : '' }))
    } catch (failure) {
      if (isConflict(failure)) {
        onConflict(errorMessage(failure))
        return
      }
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <form ref={form} className="stack" onSubmit={submit} aria-label="記成支出">
      {asksTooMuch && <ClaimAmountChoice standing={standing} asked={claim.amount} chosen={amount} onChoose={setAmount} />}
      <div className="grid-2">
        <label className="field">
          <span>金額（NT$）</span>
          <input className="input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="field">
          <span>日期</span>
          <input className="input" type="date" value={spentOn} onChange={(e) => setSpentOn(e.target.value)} />
        </label>
      </div>
      <MoneyReading text={amount} />
      {less && <ShortfallReason value={reason} onChange={setReason} />}
      <label className="field">
        <span>付給誰</span>
        <input className="input" value={payee} onChange={(e) => setPayee(e.target.value)} />
      </label>
      <label className="field">
        <span>備註</span>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
        已付款（已經匯給師傅）
      </label>
      {paid ? <PaidOnField value={paidOn} onChange={setPaidOn} /> : <ExpectedPayOnField value={expectedPayOn} spentOn={spentOn} onChange={setExpectedPayOn} hint={claimExpectedPayHint} />}
      <p className="hint">
        會記成「{claim.trade}」{paid ? '已付款' : '未付款'}支出{over > 0 && `，比議定多 ${unbrokenMoney(over)}`}。
      </p>
      <ErrorText message={error} reveal={inBar} />
      <FormButtons inBar={inBar} what={`${claimSubject(claim)}${recording === null ? '' : ` ${unbrokenMoney(recording)}`}`}>
        <button type="button" className="button button--secondary" disabled={busy} onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          確定記成支出
        </button>
      </FormButtons>
    </form>
  )
}

function ReturnForm({ claim, inBar, onDone, onCancel, onConflict }: ResolveProps) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { form } = useKeepTyping({ value: reason, what: `退回${claim.trade}請款的原因` })

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!reason.trim()) {
      setError('請寫退回原因，師傅會在連結看到')
      return
    }
    setBusy(true)
    try {
      onDone(await crewsApi.returnCrewClaim(claim.id, reason.trim()))
    } catch (failure) {
      if (isConflict(failure)) {
        onConflict(errorMessage(failure))
        return
      }
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <form ref={form} className="stack" onSubmit={submit} aria-label="退回請款">
      <label className="field">
        <span>退回原因（師傅會在連結看到）</span>
        <textarea
          className="input"
          rows={2}
          value={reason}
          maxLength={maxReason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="例：材料已含在第一期，請扣掉後再送"
        />
      </label>
      <ErrorText message={error} />
      <FormButtons inBar={inBar} what={`退回 ${claimSubject(claim)} ${unbrokenMoney(claim.amount)}`}>
        <button type="button" className="button button--secondary" disabled={busy} onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--danger" disabled={busy}>
          確定退回
        </button>
      </FormButtons>
    </form>
  )
}

function TellCrew({ claim, onDone }: { claim: CrewClaim; onDone: () => void }) {
  const [token, setToken] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    casePageApi
      .crewAssignmentLink(claim.crewAssignmentId)
      .then((link) => setToken(link.token))
      .catch((failure) => setError(errorMessage(failure)))
  }, [claim.crewAssignmentId])

  return (
    <div className="stack" role="status">
      <ErrorText message={error} />
      {token && <ShareActions reveal token={token} message={crewClaimReply(claim)} title="傳 LINE 告訴師傅" previewLabel="預覽師傅畫面" />}
      <button type="button" className="button button--quiet button--small" onClick={onDone}>
        完成
      </button>
    </div>
  )
}

type ActionsProps = { claim: ActionableClaim; inBar?: boolean; waiting?: boolean; onWorking?: (working: boolean) => void; onResolved?: (claim: CrewClaim) => void; onChanged: () => void; onConflict: (message: string) => void }

function CrewClaimActions({ claim, inBar, waiting = false, onWorking, onResolved, onChanged, onConflict }: ActionsProps) {
  const [mode, setMode] = useState<Mode>('idle')
  const show = (next: Mode) => {
    setMode(next)
    onWorking?.(next !== 'idle')
  }
  const [resolved, setResolved] = useState<CrewClaim | null>(null)
  const resolve = (updated: CrewClaim) => {
    setResolved(updated)
    onWorking?.(false)
    onResolved?.(updated)
  }
  if (resolved) {
    return <TellCrew claim={resolved} onDone={onChanged} />
  }
  const form = { claim, inBar, onDone: resolve, onCancel: () => show('idle'), onConflict }
  return (
    <>
      <ClaimPay claim={claim} />
      {mode === 'record' && <RecordForm {...form} />}
      {mode === 'return' && <ReturnForm {...form} />}
      {mode === 'idle' && !waiting && (
        <div className="button-row">
          <button type="button" className="button button--primary button--small" onClick={() => show('record')}>
            記成支出
          </button>
          <button type="button" className="button button--quiet button--small" onClick={() => show('return')}>
            退回
          </button>
        </div>
      )}
    </>
  )
}

export default CrewClaimActions
