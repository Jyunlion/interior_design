import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, errorMessage, sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { ChangeOrder, ClientRequest, ShareView } from '../../api/types.ts'
import { clientRequestOutcome, clientRequestTitle } from '../../lib/clientRequests.ts'
import { formatDate } from '../../lib/format.ts'
import { useProgressVisit } from '../../lib/progressVisit.ts'
import { revealHeading } from '../../lib/reveal.ts'
import { useSignerField } from '../../lib/signerName.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import StatusBadge from '../StatusBadge.tsx'
import DocumentLink from './DocumentLink.tsx'
import ShareFold from './ShareFold.tsx'
import SignerNameField from './SignerNameField.tsx'

const outcomeText = {
  awaiting: '等您簽認',
  approved: '您已同意',
  rejected: '您已退回',
}

const maxDescription = 500
const maxPhotos = 5

type ClientRequestSectionProps = {
  token: string
  requests: ClientRequest[]
  changeOrders: ChangeOrder[]
  canRequest: boolean
  beforeSigning?: boolean
  onUpdated: (view: ShareView) => void
}

type RequestFormProps = { token: string; beforeSigning: boolean; onUpdated: (view: ShareView) => void; onCancel: () => void }

function RequestForm({ token, beforeSigning, onUpdated, onCancel }: RequestFormProps) {
  const [location, setLocation] = useState('')
  const [description, setDescription] = useState('')
  const signer = useSignerField()
  const { name } = signer
  const [photoIds, setPhotoIds] = useState<number[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(0)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!description.trim()) {
      setError(beforeSigning ? '請寫下想問的問題' : '請寫下想問或想調整的地方')
      return
    }
    if (!name.trim()) {
      setError('請輸入您的姓名')
      return
    }
    setBusy(true)
    try {
      signer.remember(name)
      onUpdated(await api.submitClientRequest(token, { location: location.trim(), description: description.trim(), name: name.trim(), photoIds }))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack card no-print" onSubmit={handleSubmit}>
      {!beforeSigning && (
        <label className="field">
          <span>位置（選填）</span>
          <input className="input" value={location} maxLength={50} onChange={(e) => setLocation(e.target.value)} placeholder="例如：主臥" />
        </label>
      )}
      <label className="field">
        <span>{beforeSigning ? '想問什麼' : '想問或想調整什麼'}</span>
        <textarea
          className="input"
          rows={4}
          value={description}
          maxLength={maxDescription}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={beforeSigning ? '例如：付款可以分四期嗎？' : '例如：床頭兩側想各加一組插座\n或：浴室磁磚大概什麼時候貼？有問題都可以問'}
        />
      </label>
      <span className="hint">
        {description.length}/{maxDescription} 字
      </span>
      {!beforeSigning && (
        <PhotoUploader
          onPendingChange={setPhotosPending}
          upload={(file) => api.uploadSharePhoto(token, file)}
          srcFor={(id) => sharePhotoUrl(token, id)}
          photoIds={photoIds}
          onChange={(change) => setPhotoIds((ids) => change(ids).slice(0, maxPhotos))}
          full={photoIds.length >= maxPhotos}
          addLabel="拍照或選照片（最多 5 張）"
          alt="想調整的位置照片"
        />
      )}
      <SignerNameField field={signer} />
      <ErrorText message={error} />
      <button type="submit" className="button button--primary" disabled={busy || photosPending > 0}>
        送給設計師
      </button>
      <button type="button" className="button button--quiet" onClick={onCancel}>
        取消
      </button>
    </form>
  )
}

function RequestOutcome({ request, changeOrders }: { request: ClientRequest; changeOrders: ChangeOrder[] }) {
  if (request.status === 'declined') {
    return <p className="pre-wrap">設計師回覆：{request.reply}</p>
  }
  if (request.status === 'converted') {
    const order = changeOrders.find((candidate) => candidate.id === request.changeOrderId)
    const outcome = clientRequestOutcome(order)
    if (order?.shareToken && outcome !== 'drafting') {
      return (
        <div className="stack">
          <p className={`request-outcome request-outcome--${outcome}`}>
            已整理成變更單 #{order.number}：<strong>{outcomeText[outcome]}</strong>
          </p>
          <DocumentLink className={`button button--small ${outcome === 'awaiting' ? 'button--primary' : 'button--secondary'}`} token={order.shareToken}>
            {outcome === 'awaiting' ? `查看並簽認變更單 #${order.number}` : `查看變更單 #${order.number}`}
          </DocumentLink>
        </div>
      )
    }
    return <p className="muted">設計師正在整理變更單，完成後會傳連結給您確認。</p>
  }
  return <p className="muted">設計師已收到，會再跟您確認。</p>
}

function ClientRequestSection({ token, requests, changeOrders, canRequest, beforeSigning = false, onUpdated }: ClientRequestSectionProps) {
  const { asking } = useProgressVisit()
  const [askedFor] = useState(asking && beforeSigning && canRequest && requests.length === 0)
  const [writing, setWriting] = useState(askedFor)
  const title = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (askedFor) {
      revealHeading(title.current)
    }
  }, [askedFor])

  if (!canRequest && requests.length === 0) {
    return null
  }
  const body = (
    <>
      {canRequest && writing && (
        <RequestForm
          token={token}
          beforeSigning={beforeSigning}
          onCancel={() => setWriting(false)}
          onUpdated={(view) => {
            setWriting(false)
            onUpdated(view)
          }}
        />
      )}
      {canRequest && !writing && (
        <div className="stack no-print">
          <p className="hint">
            {beforeSigning ? '看完有疑問可以先問，設計師的回覆會顯示在這個連結。' : '有疑問、想加插座或改櫃子？設計師會回覆，需要變更時會開變更單給您確認。'}
          </p>
          <button type="button" className="button button--secondary" onClick={() => setWriting(true)}>
            {beforeSigning ? '先問設計師' : '提問或調整'}
          </button>
        </div>
      )}
      {requests.length > 0 && (
        <ul className="group">
          {requests.map((request) => (
            <li key={request.id} className="group__item">
              <div className="row">
                <span className="group__title">{beforeSigning ? '您的問題' : clientRequestTitle(request) || '提問或調整'}</span>
                <StatusBadge status={request.status === 'declined' ? 'replied' : request.status} />
              </div>
              <p className="pre-wrap">{request.description}</p>
              <span className="muted">
                {request.requester} {formatDate(request.createdAt)} 提出
              </span>
              <RequestOutcome request={request} changeOrders={changeOrders} />
              {request.photoIds.length > 0 && (
                <div className="photo-grid">
                  {request.photoIds.map((id) => (
                    <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
                      <img src={thumbUrl(sharePhotoUrl(token, id))} alt="想調整的位置照片" loading="lazy" />
                    </a>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  )
  if (beforeSigning) {
    return (
      <>
        <h2 ref={title} tabIndex={-1} className={requests.length === 0 ? 'no-print' : undefined}>
          簽名前想問的
        </h2>
        {body}
      </>
    )
  }
  return (
    <ShareFold id="client-requests-title" title="有問題或想調整" meta={requests.length > 0 ? `問過 ${requests.length} 件` : '可以在這裡問'}>
      {body}
    </ShareFold>
  )
}

export default ClientRequestSection
