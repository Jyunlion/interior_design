import { useState } from 'react'
import type { CrewContactDetail } from '../../api/types.ts'
import { crewStatementMessage } from '../../lib/crews.ts'
import { replySummary, replyTotals } from '../../lib/crewStatementReply.ts'
import { formatNearDateTime } from '../../lib/format.ts'
import { shareUrl } from '../../lib/share.ts'
import { useCrewLink } from '../../lib/useCrewLink.ts'
import CrewFold from './CrewFold.tsx'
import CrewLinkPanel from './CrewLinkPanel.tsx'
import { crewsApi } from '../../api/crews.ts'

type Props = { detail: CrewContactDetail; onChanged: () => void }

function CrewStatementLink({ detail, onChanged }: Props) {
  const { contact, statementToken: token, latestStatementReply: reply } = detail
  const link = useCrewLink({ make: () => crewsApi.crewStatementLink(contact.id), revoke: () => crewsApi.revokeCrewStatementLink(contact.id), onChanged })
  const [sendEmptyAnyway, setSendEmptyAnyway] = useState(false)
  const questioned = reply !== null && reply.status !== 'ok'
  const [open, setOpen] = useState(questioned)
  const changedSinceReply = reply && (reply.paidTotal !== detail.paidTotal || reply.unpaidTotal !== detail.unpaidTotal)
  const empty = detail.paidTotal === 0 && detail.unpaidTotal === 0
  const seenAt = detail.statementOpens.lastOpenedAt
  const seen = seenAt ? `師傅 ${formatNearDateTime(seenAt)} 看過` : '師傅還沒開連結'

  return (
    <CrewFold label="師傅對帳單" title="對帳單" status={token ? seen : '還沒產生'} open={open} onOpenChange={setOpen}>
      {reply && (
        <div className={questioned ? 'notice notice--warning stack' : 'notice stack'} role="group" aria-label="師傅最新回覆">
          <p className="pre-wrap">
            {reply.by} {formatNearDateTime(reply.repliedAt)} 回覆：{replySummary(reply)}
          </p>
          <p className="muted">
            {replyTotals(reply)}
            {changedSinceReply && '・之後款項有變動'}
          </p>
        </div>
      )}
      {empty && (
        <div className="stack" role="status">
          <p>這張對帳單目前沒有款項</p>
          <p className="hint">支出的付款對象可能寫成別的名字，可以把那個名字設為別名。</p>
          {!sendEmptyAnyway && (
            <button type="button" className="button button--quiet button--small" onClick={() => setSendEmptyAnyway(true)}>
              仍要傳對帳單
            </button>
          )}
        </div>
      )}
      {(!empty || sendEmptyAnyway) && (
        <>
          <p className="hint">只列他自己的款項，看不到地址、業主、報價和其他人的款項。</p>
          <CrewLinkPanel
            link={link}
            token={token}
            title={`傳對帳單給${contact.name}`}
            message={token && crewStatementMessage(contact.name, shareUrl(token))}
            makeLabel="產生對帳連結"
            renewWarning="重新產生後，舊的對帳連結就打不開了。"
          />
        </>
      )}
    </CrewFold>
  )
}

export default CrewStatementLink
