import { useCallback, useEffect, useState } from 'react'
import { api, errorMessage, photoUrl, thumbUrl } from '../../api/client.ts'
import type { CrewRequest } from '../../api/types.ts'
import { crewRequestReply, neededLabel, openCount, requestSummary } from '../../lib/crewRequests.ts'
import { formatDateTime } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import StatusBadge from '../StatusBadge.tsx'

const maxReply = 200

function ReplyToCrew({ request }: { request: CrewRequest }) {
  const [token, setToken] = useState('')
  const [error, setError] = useState('')

  async function share() {
    try {
      setToken((await api.crewAssignmentLink(request.crewAssignmentId)).token)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  if (token) {
    return <ShareActions token={token} message={crewRequestReply(request)} title="回覆師傅" previewLabel="預覽師傅畫面" />
  }
  return (
    <>
      <ErrorText message={error} />
      <button type="button" className="button button--line button--small" onClick={share}>
        LINE 回覆師傅
      </button>
    </>
  )
}

function HandleForm({ request, onDone, onCancel }: { request: CrewRequest; onDone: () => void; onCancel: () => void }) {
  const [reply, setReply] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    setBusy(true)
    try {
      await api.handleCrewRequest(request.id, reply.trim())
      onDone()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <label className="field">
        <span>回覆師傅（選填，會顯示在師傅連結）</span>
        <textarea
          className="input"
          rows={2}
          value={reply}
          maxLength={maxReply}
          onChange={(e) => setReply(e.target.value)}
          placeholder="例：明天早上 9 點送到工地"
        />
      </label>
      <ErrorText message={error} />
      <div className="button-row">
        <button type="button" className="button button--primary button--small" disabled={busy} onClick={submit}>
          標記已處理
        </button>
        <button type="button" className="button button--quiet button--small" onClick={onCancel}>
          取消
        </button>
      </div>
    </div>
  )
}

function RequestItem({ request, onChanged }: { request: CrewRequest; onChanged: () => void }) {
  const [handling, setHandling] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const needed = neededLabel(request.neededOn)

  async function reopen() {
    setBusy(true)
    try {
      await api.reopenCrewRequest(request.id)
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="group__item">
      <div className="row">
        <span className="group__title">{requestSummary(request)}</span>
        <StatusBadge status={request.status} label={request.status === 'open' ? '待處理' : '已處理'} />
      </div>
      {needed && <span className="text-warning">{needed}</span>}
      <span className="muted">
        {request.trade}・{request.requester} {formatDateTime(request.createdAt)} 從進場連結回報
      </span>
      {request.reply && <span className="muted">已回覆：{request.reply}</span>}
      {request.photoIds.length > 0 && (
        <div className="photo-grid">
          {request.photoIds.map((id) => (
            <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(photoUrl(id))} alt="師傅附的照片" loading="lazy" />
            </a>
          ))}
        </div>
      )}
      <ErrorText message={error} />
      {handling ? (
        <HandleForm
          request={request}
          onCancel={() => setHandling(false)}
          onDone={() => {
            setHandling(false)
            onChanged()
          }}
        />
      ) : (
        <div className="button-row">
          {request.status === 'open' ? (
            <button type="button" className="button button--primary button--small" onClick={() => setHandling(true)}>
              已處理
            </button>
          ) : (
            <button type="button" className="button button--quiet button--small" disabled={busy} onClick={reopen}>
              改回待處理
            </button>
          )}
          <ReplyToCrew key={`${request.status}-${request.reply}`} request={request} />
        </div>
      )}
    </li>
  )
}

function CaseCrewRequests({ caseId, onChanged }: { caseId: number; onChanged?: () => void }) {
  const [requests, setRequests] = useState<CrewRequest[]>([])
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api
      .listCrewRequests(caseId)
      .then(setRequests)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId])

  useEffect(load, [load])

  if (requests.length === 0) {
    return <ErrorText message={error} />
  }
  const open = requests.filter((request) => request.status === 'open')
  const handled = requests.filter((request) => request.status !== 'open')
  const changed = () => {
    load()
    onChanged?.()
  }
  return (
    <section className="stack" aria-label="師傅要的東西">
      <h2 className="section-title">
        師傅要的東西{openCount(requests) > 0 && <span className="muted">（{open.length} 項待處理）</span>}
      </h2>
      <ErrorText message={error} />
      {open.length > 0 && (
        <ul className="group">
          {open.map((request) => (
            <RequestItem key={request.id} request={request} onChanged={changed} />
          ))}
        </ul>
      )}
      {handled.length > 0 && (
        <details>
          <summary className="muted">已處理 {handled.length} 項</summary>
          <ul className="group">
            {handled.map((request) => (
              <RequestItem key={request.id} request={request} onChanged={changed} />
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

export default CaseCrewRequests
