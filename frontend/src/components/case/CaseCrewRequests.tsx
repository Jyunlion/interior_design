import { useCallback, useEffect, useState } from 'react'
import { api, errorMessage, photoUrl, thumbUrl } from '../../api/client.ts'
import type { CrewRequest } from '../../api/types.ts'
import { crewRequestAlerts } from '../../lib/caseAlertSources.ts'
import type { ReportCaseAlerts } from '../../lib/caseAlerts.ts'
import { crewRequestReply, crewRequestsAnchor, lineSentLabel, neededLabel, openCount, requestSummary } from '../../lib/crewRequests.ts'
import { formatDateTime } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import StatusBadge from '../StatusBadge.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'

const maxReply = 200

type ReplyProps = { request: CrewRequest; label: string; className: string; onSent: () => void }

function ReplyToCrew({ request, label, className, onSent }: ReplyProps) {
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
    return <ShareActions reveal token={token} message={crewRequestReply(request)} title="回覆師傅" previewLabel="預覽師傅畫面" onShared={onSent} />
  }
  return (
    <>
      <ErrorText message={error} />
      <button type="button" className={`button button--small ${className}`} onClick={share}>
        {label}
      </button>
    </>
  )
}

type Handled = { request: CrewRequest; token: string; linkError: string }

function HandledConfirm({ handled, onDone, onSent }: { handled: Handled; onDone: () => void; onSent: () => void }) {
  return (
    <div className="stack" role="status">
      {handled.token ? (
        <ShareActions
          reveal
          token={handled.token}
          message={crewRequestReply(handled.request)}
          title="已標記處理，傳 LINE 告訴師傅"
          previewLabel="預覽師傅畫面"
          onShared={onSent}
        />
      ) : (
        <>
          <p className="share-actions__title">已標記處理，傳 LINE 告訴師傅</p>
          <ErrorText message={handled.linkError} />
          <ReplyToCrew request={handled.request} label="LINE 回覆師傅" className="button--line" onSent={onSent} />
        </>
      )}
      <button type="button" className="button button--quiet button--small" onClick={onDone}>
        完成
      </button>
    </div>
  )
}

async function crewLinkToken(assignmentId: number): Promise<{ token: string; linkError: string }> {
  try {
    return { token: (await api.crewAssignmentLink(assignmentId)).token, linkError: '' }
  } catch (failure) {
    return { token: '', linkError: errorMessage(failure) }
  }
}

type HandleFormProps = { request: CrewRequest; onHandled: (updated: CrewRequest) => void; onSent: () => void; onDone: () => void; onCancel: () => void }

function HandleForm({ request, onHandled, onSent, onDone, onCancel }: HandleFormProps) {
  const [reply, setReply] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [handled, setHandled] = useState<Handled | null>(null)
  const { form } = useKeepTyping<HTMLDivElement>({ value: handled ? '' : reply, what: '給師傅的回覆' })

  async function submit() {
    setBusy(true)
    const link = crewLinkToken(request.crewAssignmentId)
    try {
      const updated = await api.handleCrewRequest(request.id, reply.trim())
      onHandled(updated)
      setHandled({ request: updated, ...(await link) })
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  if (handled) {
    return <HandledConfirm handled={handled} onDone={onDone} onSent={onSent} />
  }
  return (
    <div ref={form} className="stack">
      <label className="field">
        <span>回覆師傅（選填，會顯示在師傅連結，也會帶進 LINE）</span>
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
        <button type="button" className="button button--quiet button--small" disabled={busy} onClick={onCancel}>
          取消
        </button>
      </div>
    </div>
  )
}

type LocalRequest = { base: CrewRequest; value: CrewRequest }

function RequestItem({ request: listed, onChanged }: { request: CrewRequest; onChanged: () => void }) {
  const [handling, setHandling] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [local, setLocal] = useState<LocalRequest | null>(null)
  const request = local?.base === listed ? local.value : listed
  const needed = neededLabel(request.neededOn)
  const sent = lineSentLabel(request.lineSentAt)

  function update(value: CrewRequest) {
    setLocal({ base: listed, value })
  }

  async function recordSent() {
    try {
      update(await api.recordCrewRequestLineSent(request.id))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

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
      {sent && <span className="reminder-done">{sent}</span>}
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
          onHandled={update}
          onSent={recordSent}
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
          {request.status === 'open' ? (
            <ReplyToCrew key="ack" request={request} label="先回覆收到" className="button--secondary" onSent={recordSent} />
          ) : (
            <ReplyToCrew key={`handled-${request.reply}`} request={request} label="LINE 回覆師傅" className="button--line" onSent={recordSent} />
          )}
        </div>
      )}
    </li>
  )
}

type Props = { caseId: number; open?: boolean; onChanged?: () => void; onAlerts?: ReportCaseAlerts }

function CaseCrewRequests({ caseId, open: shown = true, onChanged, onAlerts }: Props) {
  const [requests, setRequests] = useState<CrewRequest[]>([])
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api
      .listCrewRequests(caseId)
      .then(setRequests)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId])

  useEffect(load, [load])
  useEffect(() => onAlerts?.(crewRequestsAnchor, crewRequestAlerts(requests)), [requests, onAlerts])

  const waiting = openCount(requests)
  if (requests.length === 0) {
    return <ErrorText message={error} />
  }
  const folded = !shown && waiting > 0
  const open = requests.filter((request) => request.status === 'open')
  const handled = requests.filter((request) => request.status !== 'open')
  const changed = () => {
    load()
    onChanged?.()
  }
  return (
    <>
      {folded && <ErrorText message={error} />}
      <section id={crewRequestsAnchor} className="stack" aria-label="師傅要的東西" hidden={folded}>
        {shown && (
          <h2 className="section-title">
            師傅要的東西{waiting > 0 && <span className="muted">（{waiting} 項待處理）</span>}
          </h2>
        )}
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
            <summary className="muted">{shown ? '' : '師傅要的東西・'}已處理 {handled.length} 項</summary>
            <ul className="group">
              {handled.map((request) => (
                <RequestItem key={request.id} request={request} onChanged={changed} />
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
  )
}

export default CaseCrewRequests
