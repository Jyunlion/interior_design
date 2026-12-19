import { useState, type FormEvent } from 'react'
import { api, errorMessage, sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { ShareCrew, ShareCrewClaim } from '../../api/types.ts'
import { claimStatusBadge, claimStatusLabel, crewClaimsSummary, maxClaimDescription, openReturnedClaims, maxClaimPhotos, parseClaimAmount } from '../../lib/crewClaims.ts'
import { claimOverLabor, crewLaborLine } from '../../lib/crewLabor.ts'
import { claimOverAgreed, crewPayLine } from '../../lib/crewPay.ts'
import { formatDateTime } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import StatusBadge from '../StatusBadge.tsx'
import ShareFold from './ShareFold.tsx'
import type { UpdateProps } from './updateProps.ts'
import { useSignerName } from '../../lib/signerName.ts'

type ClaimRowProps = UpdateProps & { crew: ShareCrew; claim: ShareCrewClaim; resubmitting: boolean; onResubmit: (id: number | null) => void }

function ClaimRow({ token, crew, claim, resubmitting, onUpdated, onResubmit }: ClaimRowProps) {
  const resubmittable = claim.status === 'returned' && !claim.resubmitted
  return (
    <li className="group__item crew-claim">
      <div className="row">
        <Money amount={claim.amount} className="group__title" />
        <StatusBadge status={claimStatusBadge(claim.status)} label={claimStatusLabel(claim.status)} />
      </div>
      <span className="pre-wrap">{claim.description}</span>
      <span className="muted">
        {claim.claimant} {formatDateTime(claim.createdAt)} {claim.resubmission ? '修改後重送' : '送出'}
      </span>
      {claim.status === 'returned' && claim.returnReason && <p className="notice notice--warning pre-wrap">退回原因：{claim.returnReason}</p>}
      {claim.photoIds.length > 0 && (
        <div className="photo-grid photo-grid--whole">
          {claim.photoIds.map((id) => (
            <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(sharePhotoUrl(token, id))} alt="請款單據" loading="lazy" />
            </a>
          ))}
        </div>
      )}
      {claim.resubmitted && <span className="muted">已重送</span>}
      {resubmitting ? (
        <ClaimForm token={token} crew={crew} from={claim} onUpdated={onUpdated} onClose={() => onResubmit(null)} />
      ) : (
        resubmittable && (
          <button type="button" className="button button--secondary no-print" onClick={() => onResubmit(claim.id)}>
            修改後重送
          </button>
        )
      )}
    </li>
  )
}

type ClaimFormProps = UpdateProps & { crew: ShareCrew; from?: ShareCrewClaim; onClose: () => void }

function ClaimForm({ token, crew, from, onUpdated, onClose }: ClaimFormProps) {
  const [amount, setAmount] = useState(from ? String(from.amount) : '')
  const [description, setDescription] = useState(from?.description ?? '')
  const [photoIds, setPhotoIds] = useState<number[]>(from?.photoIds.slice(0, maxClaimPhotos) ?? [])
  const [photosPending, setPhotosPending] = useState(0)
  const [name, setName, rememberName] = useSignerName()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const keptOldPhoto = from !== undefined && photoIds.some((id) => from.photoIds.includes(id))
  const overAgreed = claimOverAgreed(crew.pay, parseClaimAmount(amount)) || claimOverLabor(crew.labor, parseClaimAmount(amount))

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseClaimAmount(amount)
    if (parsed === null) {
      setError('請輸入要請的金額（整數元）')
      return
    }
    if (!description.trim()) {
      setError('請寫這次請款的明細')
      return
    }
    if (!name.trim()) {
      setError('請輸入您的姓名')
      return
    }
    setBusy(true)
    try {
      onUpdated(await api.submitCrewClaim(token, { name: name.trim(), amount: parsed, description: description.trim(), photoIds, resubmittedFrom: from?.id ?? null }))
      rememberName(name)
      onClose()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <form className="stack no-print" onSubmit={handleSubmit} aria-label={from ? '修改後重送請款' : '回報請款'}>
      {from && <p className="hint">改好金額或明細再送出，原本的單據照片可以保留或換掉。</p>}
      <label className="field">
        <span>這次要請多少（NT$）</span>
        <input className="input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="例：36000" />
      </label>
      {crew.pay && <p className="hint">{crewPayLine(crew.pay)}</p>}
      {crew.labor && <p className="hint">{crewLaborLine(crew.labor)}</p>}
      {overAgreed && (
        <p className="notice notice--warning" role="status">
          {overAgreed}
        </p>
      )}
      <label className="field">
        <span>明細</span>
        <textarea
          className="input"
          rows={3}
          value={description}
          maxLength={maxClaimDescription}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="例：全室配管配線第一期、追加插座 3 組"
        />
      </label>
      {keptOldPhoto && <p className="notice notice--warning">金額改了的話，記得換成新的單據照片</p>}
      <PhotoUploader
        onPendingChange={setPhotosPending}
        upload={(file) => api.uploadCrewClaimPhoto(token, file)}
        srcFor={(id) => sharePhotoUrl(token, id)}
        photoIds={photoIds}
        onChange={(ids) => setPhotoIds(ids.slice(-maxClaimPhotos))}
        disabled={photoIds.length >= maxClaimPhotos}
        addLabel="拍請款單或收據（選填）"
        alt="請款單據"
      />
      <label className="field">
        <span>您的姓名</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </label>
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onClose}>
          取消
        </button>
        <button type="submit" className="button button--primary button--large" disabled={busy || photosPending > 0}>
          送給設計師核對
        </button>
      </div>
    </form>
  )
}

export function ReturnedClaimsNotice({ claims }: { claims: ShareCrewClaim[] }) {
  const returned = openReturnedClaims(claims)
  if (returned.length === 0) {
    return null
  }
  return (
    <section className="notice notice--danger stack returned-claims" aria-label="請款被退回">
      <strong className="text-danger">請款被退回 {returned.length} 筆，請看原因</strong>
      <ul className="returned-claims__list">
        {returned.map((claim) => (
          <li key={claim.id}>
            <Money amount={claim.amount} />
            {claim.returnReason && <span className="pre-wrap">：{claim.returnReason}</span>}
          </li>
        ))}
      </ul>
      <a className="button button--secondary button--block no-print" href="#crew-claims-title">
        到下面「請款」修改後重送
      </a>
    </section>
  )
}

function CrewClaims({ token, crew, onUpdated }: UpdateProps & { crew: ShareCrew }) {
  const [open, setOpen] = useState(false)
  const [resubmitting, setResubmitting] = useState<number | null>(null)
  const claims = crew.claims ?? []
  const summary = crewClaimsSummary(claims)
  return (
    <ShareFold
      id="crew-claims-title"
      title="請款"
      meta={summary.text}
      metaTone={summary.returned > 0 ? 'danger' : undefined}
      defaultOpen={summary.returned > 0}
      className="crew-claims"
    >
      <p className="hint">這次要請的金額和明細寫在這裡，可以附請款單照片。設計師核對後會記帳，付款後這裡會顯示「已付款」。</p>
      {crew.pay && <p className="notice">{crewPayLine(crew.pay)}</p>}
      {crew.labor && <p className="notice">{crewLaborLine(crew.labor)}</p>}
      {open ? (
        <ClaimForm token={token} crew={crew} onUpdated={onUpdated} onClose={() => setOpen(false)} />
      ) : (
        <button type="button" className="button button--secondary button--large button--block no-print" onClick={() => setOpen(true)}>
          回報請款
        </button>
      )}
      {crew.statementLink && (
        <a className="button button--quiet button--block no-print" href={`/s/${crew.statementLink}`}>
          看我的對帳單（各案已付、未付合計）
        </a>
      )}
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
