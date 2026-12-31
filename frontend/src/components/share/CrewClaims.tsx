import { useState, type FormEvent } from 'react'
import type { ShareCrew, ShareCrewClaim } from '../../api/types.ts'
import { crewClaimable, defaultClaimDescription, crewClaimsSummary, maxClaimDescription, nothingLeftToClaim, openReturnedClaims, maxClaimPhotos, parseClaimAmount } from '../../lib/crewClaims.ts'
import { claimOverLabor, crewLaborLine } from '../../lib/crewLabor.ts'
import { claimOverAgreed, crewPayLine } from '../../lib/crewPay.ts'
import { formatDateTime, todayInTaipei, unbrokenMoney, wholeAmounts } from '../../lib/format.ts'
import { countedPay } from '../../lib/payBalance.ts'
import { crewPayRest, crewPayTable, crewUnpaid } from '../../lib/payTable.ts'
import { claimableOnceDone, claimStagesLine, earlyClaimReason, suggestedClaim } from '../../lib/claimStages.ts'
import { useReloadWhenChanged, useSharedSendOnce } from '../../lib/sharedPage.ts'
import ErrorText from '../ErrorText.tsx'
import MoneyReading from '../MoneyReading.tsx'
import Money from '../Money.tsx'
import PayTable from '../PayTable.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import StatusBadge from '../StatusBadge.tsx'
import FoldLink from './FoldLink.tsx'
import CrewIcon from './CrewIcon.tsx'
import ShareFold from './ShareFold.tsx'
import PendingClaimActions from './PendingClaimActions.tsx'
import type { UpdateProps } from './updateProps.ts'
import '../../styles/handover-steps.css'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import SignerNameField from './SignerNameField.tsx'
import { crewShareApi } from '../../api/crewShare.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { errorMessage } from '../../api/request.ts'
import { claimStatusBadge, claimStatusLabel } from '../../lib/crewClaimStatus.ts'

export const claimsTitleId = 'crew-claims-title'

type ClaimRowProps = UpdateProps & { crew: ShareCrew; claim: ShareCrewClaim; resubmitting: boolean; onResubmit: (id: number | null) => void }

function ClaimRow({ token, crew, claim, resubmitting, onUpdated, onResubmit }: ClaimRowProps) {
  const resubmittable = (claim.status === 'returned' || claim.status === 'withdrawn') && !claim.resubmitted
  const pending = claim.status === 'pending'
  return (
    <li className="group__item crew-claim">
      <div className="row">
        <Money amount={claim.amount} className="group__title" />
        <StatusBadge status={claimStatusBadge(claim.status)} label={claimStatusLabel(claim.status)} />
      </div>
      {claim.recordedAmount !== undefined && (
        <span className="pre-wrap">
          設計師核對後記 {unbrokenMoney(claim.recordedAmount)}
          {claim.adjustReason && `：${claim.adjustReason}`}
        </span>
      )}
      <span className="pre-wrap">{claim.description}</span>
      <span className="muted">
        {claim.claimant} {formatDateTime(claim.createdAt)} {claim.resubmission ? '修改後重送' : '送出'}
      </span>
      {claim.status === 'returned' && claim.returnReason && <p className="notice notice--warning pre-wrap">退回原因：{claim.returnReason}</p>}
      <PhotoLinks ids={claim.photoIds} srcFor={(id) => sharePhotoUrl(token, id)} alt="請款單據" className="photo-grid--whole" />
      {claim.resubmitted && <span className="muted">{claim.status === 'withdrawn' ? '已改好重送' : '已重送'}</span>}
      {resubmitting && (pending || resubmittable) && <ClaimForm token={token} crew={withoutClaim(crew, claim)} from={claim} onUpdated={onUpdated} onClose={() => onResubmit(null)} />}
      {!resubmitting && pending && <PendingClaimActions token={token} claim={claim} onUpdated={onUpdated} onCorrect={() => onResubmit(claim.id)} />}
      {!resubmitting && resubmittable && (
        <button type="button" className="button button--secondary no-print" onClick={() => onResubmit(claim.id)}>
          修改後重送
        </button>
      )}
    </li>
  )
}

function withoutClaim(crew: ShareCrew, { amount, status }: ShareCrewClaim): ShareCrew {
  if (status !== 'pending') {
    return crew
  }
  return { ...crew, pay: crew.pay && { ...crew.pay, claimed: crew.pay.claimed - amount }, labor: crew.labor && { ...crew.labor, claimed: crew.labor.claimed - amount } }
}

type ClaimFormProps = UpdateProps & { crew: ShareCrew; from?: ShareCrewClaim; initialAmount?: number; onClose: () => void }

export function ClaimForm({ token, crew, from, initialAmount, onUpdated, onClose }: ClaimFormProps) {
  const [amount, setAmount] = useState(from ? String(from.amount) : initialAmount ? String(initialAmount) : '')
  const [description, setDescription] = useState(from?.description ?? '')
  const [photoIds, setPhotoIds] = useState<number[]>(from?.photoIds.slice(0, maxClaimPhotos) ?? [])
  const [photosPending, setPhotosPending] = useState(0)
  const signer = useSignerField()
  const name = signer.name
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [early, setEarly] = useState('')
  const reloadWhenChanged = useReloadWhenChanged()
  const sendOnce = useSharedSendOnce()
  const correcting = from?.status === 'pending'
  const defaultDescription = defaultClaimDescription(crew)
  const keptOldPhoto = from !== undefined && photoIds.some((id) => from.photoIds.includes(id))
  const overAgreed = wholeAmounts(claimOverAgreed(crew.pay, parseClaimAmount(amount)) || claimOverLabor(crew.labor, parseClaimAmount(amount)))
  const stagesLine = claimStagesLine(crew.pay?.stages, crew.pay ? countedPay(crew.pay) : 0, parseClaimAmount(amount))

  function changeAmount(text: string) {
    setAmount(text)
    setEarly('')
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseClaimAmount(amount)
    if (parsed === null) {
      setError('請輸入要請的金額（整數元）')
      return
    }
    const details = description.trim() || defaultDescription
    if (!details) {
      setError('請寫這次請款的明細')
      return
    }
    if (!name.trim()) {
      setError(missingNameError(signer))
      return
    }
    setError('')
    const reason = correcting && parsed === from.amount ? '' : [earlyClaimReason(crew, parsed, todayInTaipei()), overAgreed].filter(Boolean).join('\n')
    if (reason && reason !== early) {
      setEarly(reason)
      return
    }
    setBusy(true)
    try {
      const claim = { name: name.trim(), amount: parsed, description: details, photoIds, resubmittedFrom: from?.id ?? null }
      onUpdated(await sendOnce((key) => crewShareApi.submitCrewClaim(token, claim, key)), '✓ 已告訴設計師，核對後會記帳')
      signer.remember(name)
      onClose()
    } catch (failure) {
      if (!(await reloadWhenChanged(failure))) {
        setError(errorMessage(failure))
        setBusy(false)
      }
    }
  }

  return (
    <form className="stack no-print" onSubmit={handleSubmit} aria-label={correcting ? '修改請款' : from ? '修改後重送請款' : '回報請款'}>
      {from && <p className="hint">原本的單據照片可以保留或換掉。</p>}
      <label className="field">
        <span>這次要請多少（NT$）</span>
        <input className="input" inputMode="numeric" value={amount} onChange={(e) => changeAmount(e.target.value)} placeholder="例：36000" />
      </label>
      <MoneyReading text={amount} />
      {stagesLine && <p className="hint">{stagesLine}</p>}
      {crew.pay && <p className="hint">{wholeAmounts(crewPayLine(crew.pay))}</p>}
      {crew.labor && <p className="hint">{wholeAmounts(crewLaborLine(crew.labor))}</p>}
      {overAgreed && !early && (
        <p className="notice notice--warning" role="status">
          {overAgreed}
        </p>
      )}
      <label className="field">
        <span>明細（{defaultDescription ? '選填' : '必填'}）</span>
        <textarea
          className="input"
          rows={3}
          value={description}
          maxLength={maxClaimDescription}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="例：全室配管配線第一期、追加插座 3 組"
          aria-required={!defaultDescription}
        />
      </label>
      {defaultDescription && <p className="hint">沒寫就記成「{defaultDescription}」。</p>}
      {keptOldPhoto && <p className="notice notice--warning">金額改了的話，記得換成新的單據照片</p>}
      <PhotoUploader
        onPendingChange={setPhotosPending}
        upload={(file) => crewShareApi.uploadCrewClaimPhoto(token, file)}
        srcFor={(id) => sharePhotoUrl(token, id)}
        photoIds={photoIds}
        onChange={(change) => setPhotoIds((ids) => change(ids).slice(-maxClaimPhotos))}
        full={photoIds.length >= maxClaimPhotos}
        addLabel="拍請款單或收據（選填）"
        alt="請款單據"
      />
      <SignerNameField field={signer} />
      <ErrorText message={error} />
      {early ? (
        <div className="notice notice--warning stack" role="alertdialog" aria-label="送出前確認">
          <p className="pre-wrap">{early}</p>
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary" disabled={busy} onClick={() => setEarly('')}>
              先不送
            </button>
            <button type="submit" className="button button--primary button--large" disabled={busy || photosPending > 0}>
              還是要送
            </button>
          </div>
        </div>
      ) : (
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="button button--primary button--large" disabled={busy || photosPending > 0}>
            {correcting ? '送出修改' : '送給設計師核對'}
          </button>
        </div>
      )}
    </form>
  )
}

function claimableLabel(crew: ShareCrew): string {
  return (crew.pay?.stages?.length ?? 0) > 1 ? '這期可請' : '還可請'
}

export function ClaimOffer({ token, crew, onUpdated, onDismiss }: UpdateProps & { crew: ShareCrew; onDismiss: () => void }) {
  const [filling, setFilling] = useState(false)
  const claimable = claimableOnceDone(crew)
  if (crew.unfinished.length > 0 || claimable <= 0) {
    return null
  }
  if (filling) {
    return (
      <section className="notice stack claim-offer" aria-label="完工順便請款">
        <ClaimForm token={token} crew={crew} initialAmount={suggestedClaim(crew, todayInTaipei())} onUpdated={onUpdated} onClose={onDismiss} />
      </section>
    )
  }
  return (
    <section className="notice stack claim-offer no-print" aria-label="完工順便請款">
      <strong>要一起請款嗎？{claimableLabel(crew)} {unbrokenMoney(claimable)}</strong>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onDismiss}>
          先不用
        </button>
        <button type="button" className="button button--primary button--large" onClick={() => setFilling(true)}>
          一起請款
        </button>
      </div>
    </section>
  )
}

export function ClaimNow({ token, crew, onUpdated, main = true }: UpdateProps & { crew: ShareCrew; main?: boolean }) {
  const [filling, setFilling] = useState(false)
  const claimable = claimableOnceDone(crew)
  if (filling) {
    return (
      <section className="notice stack" aria-label="現在請款">
        <ClaimForm token={token} crew={crew} initialAmount={suggestedClaim(crew, todayInTaipei())} onUpdated={onUpdated} onClose={() => setFilling(false)} />
      </section>
    )
  }
  return (
    <button type="button" className={`button ${main ? 'button--primary' : 'button--secondary'} button--large button--block no-print`} onClick={() => setFilling(true)}>
      請款，{claimableLabel(crew)} {unbrokenMoney(claimable)}
    </button>
  )
}

const claimSteps = ['回報完工', '填工錢', '請款']
const waitingStep = 1

export function ClaimWait({ text }: { text: string }) {
  return (
    <section className="card stack" aria-label="請款進度">
      <p className="crew-ahead">{text}</p>
      <ol className="handover-steps">
        {claimSteps.map((step, index) => (
          <li key={step} className={`handover-steps__step${index < waitingStep ? ' handover-steps__step--done' : ''}`} aria-current={index === waitingStep ? 'step' : undefined}>
            <span className="handover-steps__mark" aria-hidden="true">
              {index < waitingStep ? '✓' : index + 1}
            </span>
            {step}
          </li>
        ))}
      </ol>
    </section>
  )
}

export function ReturnedClaimsNotice({ claims, main = false }: { claims: ShareCrewClaim[]; main?: boolean }) {
  const returned = openReturnedClaims(claims)
  if (returned.length === 0) {
    return null
  }
  return (
    <section className="card stack returned-claims" aria-label="請款被退回">
      <strong>請款被退回 {returned.length} 筆，請看原因</strong>
      <ul className="returned-claims__list">
        {returned.map((claim) => (
          <li key={claim.id}>
            <Money amount={claim.amount} />
            {claim.returnReason && <span className="pre-wrap">：{claim.returnReason}</span>}
          </li>
        ))}
      </ul>
      <FoldLink to={claimsTitleId} className={`button button--block ${main ? 'button--primary button--large' : 'button--secondary'} no-print`}>
        到下面「請款」修改後重送
      </FoldLink>
    </section>
  )
}

type CrewClaimsProps = UpdateProps & { crew: ShareCrew; filling?: boolean; onFilling?: (filling: boolean) => void }

function CrewClaims({ token, crew, onUpdated, filling, onFilling }: CrewClaimsProps) {
  const [ownOpen, setOwnOpen] = useState(false)
  const open = filling ?? ownOpen
  const setOpen = onFilling ?? setOwnOpen
  const [resubmitting, setResubmitting] = useState<number | null>(null)
  const claims = crew.claims ?? []
  const table = crewPayTable(crew)
  const rest = crewPayRest(crew)
  const allClaimed = nothingLeftToClaim(crew)
  const summary = crewClaimsSummary(claims, crewClaimable(crew), crewUnpaid(crew))
  const statementLink = crew.statementLink && (
    <a className="button button--quiet button--block no-print" href={`/s/${crew.statementLink}`}>
      看我的對帳單（各案已付、未付合計）
    </a>
  )
  if (!crew.pay && !crew.labor && claims.length === 0) {
    return statementLink || null
  }
  return (
    <ShareFold
      icon={<CrewIcon shape="claims" />}
      id={claimsTitleId}
      title="請款"
      meta={summary.text}
      metaTone={summary.returned > 0 ? 'todo' : undefined}
      className="crew-claims"
    >
      <p className="hint">設計師核對後會記帳，付款後這裡會顯示「已付款」。</p>
      {table && <PayTable table={table} />}
      {rest && !open && <p>{wholeAmounts(rest)}</p>}
      {open ? (
        <ClaimForm token={token} crew={crew} initialAmount={suggestedClaim(crew, todayInTaipei())} onUpdated={onUpdated} onClose={() => setOpen(false)} />
      ) : (
        <button type="button" className={`button ${allClaimed ? 'button--quiet' : 'button--secondary button--large'} button--block no-print`} onClick={() => setOpen(true)}>
          {allClaimed ? '有額外的工作要請款' : '回報請款'}
        </button>
      )}
      {statementLink}
      {claims.length > 0 && (
        <ul className="group">
          {claims.map((claim) => (
            <ClaimRow
              key={claim.id}
              token={token}
              crew={crew}
              claim={claim}
              resubmitting={resubmitting === claim.id}
              onUpdated={onUpdated}
              onResubmit={setResubmitting}
            />
          ))}
        </ul>
      )}
    </ShareFold>
  )
}

export default CrewClaims
