import { useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { CrewContactDetail } from '../api/types.ts'
import { formatShortDateTime } from '../lib/format.ts'
import { crewStatementMessage } from '../lib/crews.ts'
import { shareUrl } from '../lib/share.ts'
import ErrorText from './ErrorText.tsx'
import ShareActions from './ShareActions.tsx'
import { replySummary, replyTotals } from '../lib/crewStatementReply.ts'

type Props = {
  contactId: number
  name: string
  token: string
  detail: Pick<CrewContactDetail, 'statementOpens' | 'latestStatementReply' | 'paidTotal' | 'unpaidTotal'>
  onChanged: () => void
}

function openedText(detail: Props['detail']): string {
  const opens = detail.statementOpens
  return opens.lastOpenedAt ? `師傅 ${formatShortDateTime(opens.lastOpenedAt)} 看過` : '師傅還沒開連結'
}

function CrewStatementLink({ contactId, name, token, detail, onChanged }: Props) {
  const reply = detail.latestStatementReply
  const changedSinceReply = reply && (reply.paidTotal !== detail.paidTotal || reply.unpaidTotal !== detail.unpaidTotal)
  const [busy, setBusy] = useState(false)
  const [confirmingRenew, setConfirmingRenew] = useState(false)
  const [error, setError] = useState('')
  const [sendEmptyAnyway, setSendEmptyAnyway] = useState(false)
  const empty = detail.paidTotal === 0 && detail.unpaidTotal === 0
  const blocked = empty && !sendEmptyAnyway

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    try {
      await action()
      setError('')
      setConfirmingRenew(false)
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card stack" aria-label="師傅對帳單">
      <h2 className="section-title">師傅對帳單</h2>
      <p className="hint">
        傳連結給{name}，他可以自己看各案應付、已付金額和付款日，不用再來問。只列付款對象是「{name}」或他的別名的支出（含工種和備註），不會顯示地址、業主、報價、收據或其他人的款項。
      </p>
      {token && <p className="muted">{openedText(detail)}</p>}
      {reply && (
        <div className={reply.status === 'ok' ? 'notice stack' : 'notice notice--warning stack'} aria-label="師傅最新回覆">
          <p className="pre-wrap">
            {reply.by} {formatShortDateTime(reply.repliedAt)} 回覆：{replySummary(reply)}
          </p>
          <p className="muted">
            {replyTotals(reply)}
            {changedSinceReply && '・之後款項有變動'}
          </p>
        </div>
      )}
      {empty && (
        <div className="notice notice--warning stack" role="status">
          <p>這張對帳單目前沒有款項</p>
          <p className="hint">師傅打開只會看到空白。先確認支出的付款對象是不是寫成別的名字，可以把那個名字設為別名。</p>
          {!sendEmptyAnyway && (
            <button type="button" className="button button--quiet button--small" onClick={() => setSendEmptyAnyway(true)}>
              仍要傳對帳單
            </button>
          )}
        </div>
      )}
      <ErrorText message={error} />
      {!token && !blocked && (
        <button type="button" className="button button--primary" disabled={busy} onClick={() => run(() => api.crewStatementLink(contactId))}>
          產生對帳連結
        </button>
      )}
      {token && !blocked && (
        <>
          <ShareActions
            token={token}
            title={`傳對帳單給${name}`}
            message={crewStatementMessage(name, shareUrl(token))}
            previewLabel="預覽師傅畫面"
            onRevoke={() => run(() => api.revokeCrewStatementLink(contactId))}
          />
          {confirmingRenew ? (
            <div className="notice notice--warning stack">
              <p>重新產生後，舊的對帳連結就打不開了。</p>
              <div className="button-row">
                <button type="button" className="button button--secondary button--small" onClick={() => setConfirmingRenew(false)}>
                  取消
                </button>
                <button type="button" className="button button--primary button--small" disabled={busy} onClick={() => run(() => api.crewStatementLink(contactId))}>
                  確定重新產生
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="button button--quiet button--small" onClick={() => setConfirmingRenew(true)}>
              重新產生連結
            </button>
          )}
        </>
      )}
    </section>
  )
}

export default CrewStatementLink
