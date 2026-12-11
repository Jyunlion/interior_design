import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, errorMessage, photoUrl, thumbUrl } from '../../api/client.ts'
import type { ClientRequest } from '../../api/types.ts'
import { formatDate } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import StatusBadge from '../StatusBadge.tsx'

const maxReply = 200

function DeclineForm({ request, onDone, onCancel }: { request: ClientRequest; onDone: () => void; onCancel: () => void }) {
  const [reply, setReply] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (!reply.trim()) {
      setError('請填寫給業主的回覆')
      return
    }
    setBusy(true)
    try {
      await api.declineClientRequest(request.id, reply.trim())
      onDone()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <label className="field">
        <span>回覆業主（會顯示在進度連結）</span>
        <textarea
          className="input"
          rows={2}
          value={reply}
          maxLength={maxReply}
          onChange={(e) => setReply(e.target.value)}
          placeholder="例如：樑下高度不夠，下次到現場再討論"
        />
      </label>
      <ErrorText message={error} />
      <div className="button-row">
        <button type="button" className="button button--primary button--small" disabled={busy} onClick={submit}>
          送出回覆
        </button>
        <button type="button" className="button button--quiet button--small" onClick={onCancel}>
          取消
        </button>
      </div>
    </div>
  )
}

function RequestItem({ request, onChanged }: { request: ClientRequest; onChanged: () => void }) {
  const navigate = useNavigate()
  const [declining, setDeclining] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function convert() {
    setBusy(true)
    try {
      const converted = await api.convertClientRequest(request.id)
      onChanged()
      if (converted.changeOrderId) {
        navigate(`/change-orders/${converted.changeOrderId}`)
      }
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <li className="group__item">
      <div className="row">
        <span className="group__title">{request.location || '想調整'}</span>
        <StatusBadge status={request.status} />
      </div>
      <p className="pre-wrap">{request.description}</p>
      <span className="muted">
        {request.requester} {formatDate(request.createdAt)} 從進度連結提出
      </span>
      {request.photoIds.length > 0 && (
        <div className="photo-grid">
          {request.photoIds.map((id) => (
            <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(photoUrl(id))} alt="業主附的照片" loading="lazy" />
            </a>
          ))}
        </div>
      )}
      {request.status === 'declined' && <span className="muted">已回覆：{request.reply}</span>}
      {request.status === 'converted' && request.changeOrderId && (
        <Link className="button button--secondary button--small" to={`/change-orders/${request.changeOrderId}`}>
          看變更單
        </Link>
      )}
      <ErrorText message={error} />
      {request.status === 'received' && !declining && (
        <div className="button-row">
          <button type="button" className="button button--primary button--small" disabled={busy} onClick={convert}>
            轉成變更單草稿
          </button>
          <button type="button" className="button button--quiet button--small" onClick={() => setDeclining(true)}>
            不處理
          </button>
        </div>
      )}
      {request.status === 'received' && declining && (
        <DeclineForm
          request={request}
          onCancel={() => setDeclining(false)}
          onDone={() => {
            setDeclining(false)
            onChanged()
          }}
        />
      )}
    </li>
  )
}

function CaseClientRequests({ caseId }: { caseId: number }) {
  const [requests, setRequests] = useState<ClientRequest[]>([])
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api
      .listClientRequests(caseId)
      .then(setRequests)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId])

  useEffect(load, [load])

  if (requests.length === 0) {
    return <ErrorText message={error} />
  }
  const open = requests.filter((request) => request.status === 'received').length
  return (
    <div className="stack">
      <h2>業主想調整{open > 0 && <span className="muted">（{open} 項待回覆）</span>}</h2>
      <ErrorText message={error} />
      <ul className="group">
        {requests.map((request) => (
          <RequestItem key={request.id} request={request} onChanged={load} />
        ))}
      </ul>
    </div>
  )
}

export default CaseClientRequests
