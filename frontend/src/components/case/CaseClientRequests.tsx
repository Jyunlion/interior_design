import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, errorMessage, photoUrl, thumbUrl } from '../../api/client.ts'
import type { ChangeOrder, ClientRequest } from '../../api/types.ts'
import { clientRequestOutcome, clientRequestSourceName, clientRequestTitle, convertedRequestMessage, declineReplyMessage } from '../../lib/clientRequests.ts'
import { formatDate } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import StatusBadge from '../StatusBadge.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'

const maxReply = 200

const outcomeText = {
  drafting: '變更單草稿還沒送出，補上項目金額後送給業主簽認',
  awaiting: '等業主簽認',
  approved: '業主已同意',
  rejected: '業主已退回',
}

type RequestContext = { caseId: number; clientName: string; orders: ChangeOrder[] }

type DeclinedReplyProps = { request: ClientRequest; context: RequestContext; initialToken: string; onChanged: () => void }

function DeclinedReply({ request, context, initialToken, onChanged }: DeclinedReplyProps) {
  const [progressToken, setProgressToken] = useState(request.sourceToken || initialToken)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function share() {
    try {
      setProgressToken((await api.progressLink(context.caseId)).token)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function reopen() {
    setBusy(true)
    try {
      await api.reopenClientRequest(request.id)
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <span className="muted">已回覆：{request.reply}</span>
      <ErrorText message={error} />
      {progressToken && (
        <ShareActions token={progressToken} message={declineReplyMessage(context.clientName, request)} title="把回覆傳給業主" previewLabel={request.sourceToken ? '預覽業主畫面' : '預覽進度連結'} />
      )}
      <div className="button-row">
        {!progressToken && (
          <button type="button" className="button button--secondary button--small" onClick={share}>
            傳回覆到 LINE
          </button>
        )}
        <button type="button" className="button button--quiet button--small" disabled={busy} onClick={reopen}>
          改回待回覆
        </button>
      </div>
    </div>
  )
}

function ConvertedOutcome({ request, context }: { request: ClientRequest; context: RequestContext }) {
  const [sharing, setSharing] = useState(false)
  const order = context.orders.find((candidate) => candidate.id === request.changeOrderId)
  const outcome = clientRequestOutcome(order)
  return (
    <div className="stack">
      {order && (
        <span className="muted">
          變更單 #{order.number}：{outcomeText[outcome]}
        </span>
      )}
      {sharing && order?.shareToken && outcome === 'awaiting' ? (
        <ShareActions reveal token={order.shareToken} message={convertedRequestMessage(context.clientName, request, order)} title="通知業主簽認" />
      ) : (
        <div className="button-row">
          {outcome === 'awaiting' && order?.shareToken && (
            <button type="button" className="button button--secondary button--small" onClick={() => setSharing(true)}>
              傳 LINE 給業主
            </button>
          )}
          <Link className="button button--secondary button--small" to={`/change-orders/${request.changeOrderId}`}>
            看變更單
          </Link>
        </div>
      )}
    </div>
  )
}

function DeclineForm({ request, onDone, onCancel }: { request: ClientRequest; onDone: (progressToken: string) => void; onCancel: () => void }) {
  const [reply, setReply] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { form } = useKeepTyping<HTMLDivElement>({ value: reply, what: '給業主的回覆' })

  async function submit() {
    if (!reply.trim()) {
      setError('請填寫給業主的回覆')
      return
    }
    setBusy(true)
    try {
      await api.declineClientRequest(request.id, reply.trim())
      const link = request.sourceToken ? { token: request.sourceToken } : await api.progressLink(request.caseId).catch(() => ({ token: '' }))
      onDone(link.token)
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <div ref={form} className="stack">
      <label className="field">
        <span>回覆業主（會顯示在{clientRequestSourceName(request) || '進度'}連結）</span>
        <textarea
          className="input"
          rows={2}
          value={reply}
          maxLength={maxReply}
          onChange={(e) => setReply(e.target.value)}
          placeholder={request.sourceKind ? '例如：可以分四期，我改好再傳給您' : '例如：樑下高度不夠，下次到現場再討論'}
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

type RequestItemProps = { request: ClientRequest; context: RequestContext; title?: string; onChanged: () => void }

export function RequestItem({ request, context, title = clientRequestTitle(request), onChanged }: RequestItemProps) {
  const navigate = useNavigate()
  const [declining, setDeclining] = useState(false)
  const [replyToken, setReplyToken] = useState('')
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
        <span className="group__title">{title || '想調整'}</span>
        <StatusBadge status={request.status} label={request.sourceKind && request.status === 'declined' ? '已回覆' : undefined} />
      </div>
      <p className="pre-wrap">{request.description}</p>
      <span className="muted">
        {request.requester} {formatDate(request.createdAt)} 從{clientRequestSourceName(request) || '進度'}連結提出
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
      {request.status === 'declined' && <DeclinedReply request={request} context={context} initialToken={replyToken} onChanged={onChanged} />}
      {request.status === 'converted' && request.changeOrderId && <ConvertedOutcome request={request} context={context} />}
      <ErrorText message={error} />
      {request.status === 'received' && !declining && (
        <div className="button-row">
          {!request.sourceKind && (
            <button type="button" className="button button--primary button--small" disabled={busy} onClick={convert}>
              轉成變更單草稿
            </button>
          )}
          <button type="button" className={`button button--small ${request.sourceKind ? 'button--primary' : 'button--quiet'}`} onClick={() => setDeclining(true)}>
            {request.sourceKind ? '回覆業主' : '不處理'}
          </button>
        </div>
      )}
      {request.status === 'received' && declining && (
        <DeclineForm
          request={request}
          onCancel={() => setDeclining(false)}
          onDone={(token) => {
            setReplyToken(token)
            setDeclining(false)
            onChanged()
          }}
        />
      )}
    </li>
  )
}

type Props = { caseId: number; clientName?: string; orders?: ChangeOrder[]; onChanged?: () => void }

function CaseClientRequests({ caseId, clientName = '', orders = [], onChanged }: Props) {
  const [requests, setRequests] = useState<ClientRequest[]>([])
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api
      .listClientRequests(caseId)
      .then(setRequests)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId])

  useEffect(load, [load])

  const refresh = () => {
    load()
    onChanged?.()
  }

  if (requests.length === 0) {
    return <ErrorText message={error} />
  }
  const open = requests.filter((request) => request.status === 'received').length
  return (
    <div className="stack">
      <h2>業主提問與調整{open > 0 && <span className="muted">（{open} 項待回覆）</span>}</h2>
      <ErrorText message={error} />
      <ul className="group">
        {requests.map((request) => (
          <RequestItem key={request.id} request={request} context={{ caseId, clientName, orders }} onChanged={refresh} />
        ))}
      </ul>
    </div>
  )
}

export default CaseClientRequests
