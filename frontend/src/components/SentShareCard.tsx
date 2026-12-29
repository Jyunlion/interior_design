import { useState } from 'react'
import type { LinkState } from '../api/types.ts'
import { openedLabel, sendPhase } from '../lib/linkOpens.ts'
import { markLinkSent, takeBackLinkSent } from '../lib/sentLinks.ts'
import { copyText, messageWithLink, shareUrl } from '../lib/share.ts'
import { useNothingUnsaved } from '../lib/unsavedEdits.ts'
import type { Needed } from '../lib/useLoaded.ts'
import { allLoaded } from '../lib/useWhenLoaded.ts'
import LineShareLink from './LineShareLink.tsx'
import StatusBadge from './StatusBadge.tsx'
import TakeBackSent from './TakeBackSent.tsx'

type Props = {
  token: string
  message: string
  needs?: Needed[]
  link: LinkState | undefined
  status?: string
  statusLabel?: string
  onShared?: () => void
  onTakenBack?: () => void
  sentFromBar?: boolean
}

function SentShareCard({ token, message, needs, link, status = 'sent', statusLabel, onShared, onTakenBack, sentFromBar = false }: Props) {
  const [copied, setCopied] = useState<boolean | null>(null)
  const url = shareUrl(token)
  const nothingUnsaved = useNothingUnsaved()
  const phase = sendPhase(link)
  const text = messageWithLink(message, token)

  async function handleCopy() {
    if (nothingUnsaved()) {
      const done = await copyText(text)
      setCopied(done)
      if (done) {
        markLinkSent(token)
        onShared?.()
      }
    }
  }

  return (
    <section className="sent-card" aria-label="業主連結">
      <p className="sent-card__status">
        {phase === 'unsent' ? <StatusBadge status="draft" label="還沒傳給業主" /> : <StatusBadge status={status} label={statusLabel} />}
        {phase !== 'unsent' && <span className="muted">{openedLabel(link)}</span>}
        {phase === 'sent' && <TakeBackSent onTakeBack={() => takeBackLinkSent(token).then(onTakenBack)} />}
      </p>
      <div className="button-row button-row--split">
        {sentFromBar ? (
          <a className="button button--secondary button--small" href={url} target="_blank" rel="noreferrer">
            預覽業主畫面
          </a>
        ) : (
          <LineShareLink className="button button--line button--small" token={token} message={text} needs={needs} onShared={onShared}>
            傳到 LINE
          </LineShareLink>
        )}
        <button type="button" className="button button--secondary button--small" disabled={!allLoaded(needs ?? [])} onClick={handleCopy}>
          {copied ? '已複製' : '複製文字'}
        </button>
      </div>
      {copied === false && <p className="hint pre-wrap">{`這台裝置不讓網頁複製，請選取下面的文字複製：\n${text}`}</p>}
      {!sentFromBar && (
        <a className="sent-card__preview" href={url} target="_blank" rel="noreferrer">
          預覽業主畫面
        </a>
      )}
    </section>
  )
}

export default SentShareCard
