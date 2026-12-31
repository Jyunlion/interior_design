import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import type { ChangeOrder, ClientRequest } from '../../api/types.ts'
import { clientRequestOutcome, convertedRequestMessage, declineReplyMessage } from '../../lib/clientRequests.ts'
import { daysWaitingSince } from '../../lib/clientReminders.ts'
import { formatNearDate, todayInTaipei } from '../../lib/format.ts'
import { longWaitDays } from '../../lib/waitingSince.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import StatusBadge from '../StatusBadge.tsx'
import RequestPhotos from './RequestPhotos.tsx'
import '../../styles/quote-change.css'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { casePageApi } from '../../api/casePage.ts'
import { quotesApi } from '../../api/quotes.ts'
import { errorMessage } from '../../api/request.ts'
import { isListQuestion, clientRequestSourceName, clientRequestTitle } from '../../lib/clientRequestNames.ts'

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
      setProgressToken((await casePageApi.progressLink(context.caseId)).token)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function reopen() {
    setBusy(true)
    try {
      await quotesApi.reopenClientRequest(request.id)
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

function replyExample(request: ClientRequest): string {
  if (isListQuestion(request)) {
    return '例如：這裡有樑，只能這樣排；我到現場再跟您說明'
  }
  switch (request.sourceKind) {
    case 'selections':
      return '例如：這款是霧面的，好清也不滑'
    case 'drawing_approval':
      return '例如：可以，我加上去再傳新版給您'
    case 'settlement':
      return '例如：拆除含清運，明細我用 LINE 傳給您'
    case 'meeting':
      return '例如：您說得對，我改好再傳給您'
    default:
      return request.sourceKind ? '例如：可以分四期，我改好再傳給您' : '例如：樑下高度不夠，下次到現場再討論'
  }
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
      await quotesApi.declineClientRequest(request.id, reply.trim())
      const link = request.sourceToken ? { token: request.sourceToken } : await casePageApi.progressLink(request.caseId).catch(() => ({ token: '' }))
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
          placeholder={replyExample(request)}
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

function RequestWait({ since }: { since: string }) {
  const days = Math.max(0, daysWaitingSince(since, todayInTaipei()))
  return <span className={days >= longWaitDays ? 'text-warning request-wait' : 'request-wait'}>{days > 0 ? `等你 ${days} 天` : '今天問的'}</span>
}

type RequestItemProps = { request: ClientRequest; context: RequestContext; title?: string; onChanged: () => void }

function RequestItem({ request, context, title = clientRequestTitle(request), onChanged }: RequestItemProps) {
  const navigate = useNavigate()
  const [declining, setDeclining] = useState(false)
  const [replyToken, setReplyToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function convert() {
    setBusy(true)
    try {
      const converted = await quotesApi.convertClientRequest(request.id)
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
        <span className="group__title">{title || '提問或調整'}</span>
        {request.status === 'received' ? (
          <RequestWait since={request.createdAt} />
        ) : (
          <StatusBadge status={request.status} label={request.status === 'declined' ? '已回覆' : undefined} />
        )}
      </div>
      <p className="pre-wrap">{request.description}</p>
      <span className="muted">
        {request.requester} {formatNearDate(request.createdAt)} 從{clientRequestSourceName(request) || '進度'}連結提出
      </span>
      {request.photoIds.length > 0 && <RequestPhotos ids={request.photoIds} place={title || request.requester} />}
      {request.status === 'declined' && <DeclinedReply request={request} context={context} initialToken={replyToken} onChanged={onChanged} />}
      {request.status === 'converted' && request.changeOrderId && <ConvertedOutcome request={request} context={context} />}
      <ErrorText message={error} />
      {request.status === 'received' && !declining && (
        <div className="button-row">
          <button type="button" className="button button--primary button--small" onClick={() => setDeclining(true)}>
            回覆業主
          </button>
          {!request.sourceKind && (
            <button type="button" className="button button--quiet button--small" disabled={busy} onClick={convert}>
              轉成變更單草稿
            </button>
          )}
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

export default RequestItem
