import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, api, errorMessage, photoUrl, thumbUrl } from '../../api/client.ts'
import type { CrewClaim } from '../../api/types.ts'
import { crewClaimAlerts } from '../../lib/caseAlertSources.ts'
import type { ReportCaseAlerts } from '../../lib/caseAlerts.ts'
import {
  claimPayee,
  claimStatusBadge,
  claimStatusLabel,
  crewClaimReply,
  crewClaimsAnchor,
  designerClaimStatus,
  parseClaimAmount,
} from '../../lib/crewClaims.ts'
import { claimStanding } from '../../lib/claimPay.ts'
import { claimExpectedPayHint, expectedPayOnError } from '../../lib/expenses.ts'
import { formatDateTime, todayInTaipei, unbrokenMoney } from '../../lib/format.ts'
import ClaimAmountChoice from '../ClaimAmountChoice.tsx'
import ClaimPay, { type CheckedClaim } from '../ClaimPay.tsx'
import ErrorText from '../ErrorText.tsx'
import MoneyReading from '../MoneyReading.tsx'
import ExpectedPayOnField from '../ExpectedPayOnField.tsx'
import PaidOnField from '../PaidOnField.tsx'
import Money from '../Money.tsx'
import ShareActions from '../ShareActions.tsx'
import StatusBadge from '../StatusBadge.tsx'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'

const maxReason = 200

type Mode = 'idle' | 'record' | 'return'

export type ActionableClaim = CheckedClaim & Pick<CrewClaim, 'id' | 'description'>

type ResolveProps = { claim: ActionableClaim; onDone: (updated: CrewClaim) => void; onCancel: () => void; onConflict: (message: string) => void }

function isConflict(failure: unknown): boolean {
  return failure instanceof ApiError && failure.status === 409
}

function RecordForm({ claim, onDone, onCancel, onConflict }: ResolveProps) {
  const standing = claimStanding(claim)
  const asksTooMuch = standing !== null && standing.over > 0
  const [amount, setAmount] = useState(asksTooMuch ? '' : String(claim.amount))
  const [spentOn, setSpentOn] = useState(todayInTaipei())
  const [payee, setPayee] = useState(claimPayee(claim))
  const [note, setNote] = useState(claim.description)
  const [paid, setPaid] = useState(false)
  const [paidOn, setPaidOn] = useState(todayInTaipei())
  const [expectedPayOn, setExpectedPayOn] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const { form } = useKeepTyping({ value: [amount, spentOn, payee, note, paid, paidOn, expectedPayOn], what: `${claim.trade}請款要記的支出` })
  const over = claimStanding(claim, parseClaimAmount(amount) ?? 0)?.over ?? 0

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
      onDone(await api.recordCrewClaim(claim.id, { amount: parsed, spentOn, payee: payee.trim(), note: note.trim(), paid, paidOn: paid ? paidOn : '', expectedPayOn: paid ? '' : expectedPayOn }))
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
      <ErrorText message={error} />
      <div className="button-row">
        <button type="submit" className="button button--primary button--small" disabled={busy}>
          確定記成支出
        </button>
        <button type="button" className="button button--quiet button--small" disabled={busy} onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  )
}

function ReturnForm({ claim, onDone, onCancel, onConflict }: ResolveProps) {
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
      onDone(await api.returnCrewClaim(claim.id, reason.trim()))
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
      <div className="button-row">
        <button type="submit" className="button button--danger button--small" disabled={busy}>
          確定退回
        </button>
        <button type="button" className="button button--quiet button--small" disabled={busy} onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  )
}

function TellCrew({ claim, onDone }: { claim: CrewClaim; onDone: () => void }) {
  const [token, setToken] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    api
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

type ActionsProps = { claim: ActionableClaim; onResolved?: (claim: CrewClaim) => void; onChanged: () => void; onConflict: (message: string) => void }

export function CrewClaimActions({ claim, onResolved, onChanged, onConflict }: ActionsProps) {
  const [mode, setMode] = useState<Mode>('idle')
  const [resolved, setResolved] = useState<CrewClaim | null>(null)
  const resolve = (updated: CrewClaim) => {
    setResolved(updated)
    onResolved?.(updated)
  }
  if (resolved) {
    return <TellCrew claim={resolved} onDone={onChanged} />
  }
  const form = { claim, onDone: resolve, onCancel: () => setMode('idle'), onConflict }
  return (
    <>
      <ClaimPay claim={claim} />
      {mode === 'record' && <RecordForm {...form} />}
      {mode === 'return' && <ReturnForm {...form} />}
      {mode === 'idle' && (
        <div className="button-row">
          <button type="button" className="button button--primary button--small" onClick={() => setMode('record')}>
            記成支出
          </button>
          <button type="button" className="button button--quiet button--small" onClick={() => setMode('return')}>
            退回
          </button>
        </div>
      )}
    </>
  )
}

type ClaimItemProps = { claim: CrewClaim; before?: CrewClaim; resolved?: CrewClaim; onResolved: (claim: CrewClaim) => void; onChanged: () => void; onConflict: (message: string) => void }

function ClaimItem({ claim: listed, before, resolved, onResolved, onChanged, onConflict }: ClaimItemProps) {
  const claim = resolved ?? listed
  const status = designerClaimStatus(claim)
  const recorded = claim.expenseAmount ?? claim.amount

  return (
    <li className="group__item crew-claim">
      <div className="row">
        <Money amount={claim.amount} className="group__title" />
        <StatusBadge status={claimStatusBadge(status)} label={claimStatusLabel(status)} />
      </div>
      <span className="pre-wrap">{claim.description}</span>
      <span className="muted">
        {claim.trade}・{claim.claimant} {formatDateTime(claim.createdAt)} {claim.resubmittedFrom ? '修改後重送' : '從進場連結請款'}
        {before && before.amount !== claim.amount && `，原本請 ${unbrokenMoney(before.amount)}`}
      </span>
      {recorded !== claim.amount && <span className="muted">記成支出 {unbrokenMoney(recorded)}</span>}
      {claim.status === 'withdrawn' && claim.resolvedAt && <span className="muted">師傅 {formatDateTime(claim.resolvedAt)} {claim.resubmitted ? '改好重送' : '撤回'}</span>}
      {claim.status === 'returned' && <span className="muted">退回原因：{claim.returnReason}</span>}
      {claim.status === 'returned' && claim.resubmitted && <span className="muted">師傅已修改後重送</span>}
      {claim.photoIds.length > 0 && (
        <div className="photo-grid photo-grid--whole">
          {claim.photoIds.map((id) => (
            <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(photoUrl(id))} alt="師傅附的請款單據" loading="lazy" />
            </a>
          ))}
        </div>
      )}
      {listed.status === 'pending' && <CrewClaimActions claim={listed} onResolved={onResolved} onChanged={onChanged} onConflict={onConflict} />}
    </li>
  )
}

type Props = { caseId: number; open?: boolean; onChanged?: () => void; onAlerts?: ReportCaseAlerts }

function CaseCrewClaims({ caseId, open = true, onChanged, onAlerts }: Props) {
  const [claims, setClaims] = useState<CrewClaim[]>([])
  const [resolved, setResolved] = useState<ReadonlyMap<number, CrewClaim>>(new Map())
  const [error, setError] = useState('')

  const { load } = useFreshLoad(
    `${caseId}:${open}`,
    () => api.listCrewClaims(caseId),
    (loaded) => {
      const stillPending = new Set(loaded.filter((claim) => claim.status === 'pending').map((claim) => claim.id))
      setClaims(loaded)
      setResolved((current) => new Map([...current].filter(([id]) => stillPending.has(id))))
    },
    (failure) => setError(errorMessage(failure)),
  )

  useEffect(
    () => onAlerts?.(crewClaimsAnchor, crewClaimAlerts(claims.filter((claim) => claim.status === 'pending' && !resolved.has(claim.id)))),
    [claims, resolved, onAlerts],
  )

  const folded = !open && claims.some((claim) => claim.status === 'pending')
  if (claims.length === 0) {
    return <ErrorText message={error} />
  }
  const pending = claims.filter((claim) => claim.status === 'pending')
  const done = claims.filter((claim) => claim.status !== 'pending')
  const waiting = pending.filter((claim) => !resolved.has(claim.id)).length
  const markResolved = (claim: CrewClaim) => {
    setResolved((current) => new Map(current).set(claim.id, claim))
    setError('')
    onChanged?.()
  }
  const changed = () => {
    void load()
    onChanged?.()
  }
  const conflicted = (message: string) => {
    changed()
    setError(message)
  }
  const replacedBy = (claim: CrewClaim) => claims.find((earlier) => earlier.id === claim.resubmittedFrom)
  return (
    <>
      {folded && <ErrorText message={error} />}
      <section id={crewClaimsAnchor} className="stack" aria-label="師傅請款" hidden={folded}>
        {open && (
          <h2 className="section-title">
            師傅請款{waiting > 0 && <span className="muted">（{waiting} 筆待核對）</span>}
          </h2>
        )}
        <ErrorText message={error} />
        {pending.length > 0 && (
          <ul className="group">
            {pending.map((claim) => (
              <ClaimItem key={claim.id} claim={claim} before={replacedBy(claim)} resolved={resolved.get(claim.id)} onResolved={markResolved} onChanged={changed} onConflict={conflicted} />
            ))}
          </ul>
        )}
        {done.length > 0 && (
          <details>
            <summary className="muted">{open ? '' : '師傅請款・'}已處理 {done.length} 筆</summary>
            <ul className="group">
              {done.map((claim) => (
                <ClaimItem key={claim.id} claim={claim} before={replacedBy(claim)} onResolved={markResolved} onChanged={changed} onConflict={conflicted} />
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
  )
}

export default CaseCrewClaims
