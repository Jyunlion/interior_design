import { useState } from 'react'
import { copyText, messageWithLink, shareUrl } from '../lib/share.ts'
import { useNothingUnsaved } from '../lib/unsavedEdits.ts'
import type { Needed } from '../lib/useLoaded.ts'
import LineShareLink from './LineShareLink.tsx'
import StatusBadge from './StatusBadge.tsx'

type Props = {
  token: string
  message: string
  needs?: Needed[]
  opened: string
  status?: string
  statusLabel?: string
  onShared?: () => void
  sentFromBar?: boolean
}

function SentShareCard({ token, message, needs, opened, status = 'sent', statusLabel, onShared, sentFromBar = false }: Props) {
  const [copied, setCopied] = useState<boolean | null>(null)
  const url = shareUrl(token)
  const nothingUnsaved = useNothingUnsaved()

  async function handleCopy() {
    if (nothingUnsaved()) {
      const done = await copyText(url)
      setCopied(done)
      if (done) {
        onShared?.()
      }
    }
  }

  return (
    <section className="sent-card" aria-label="業主連結">
      <p className="sent-card__status">
        <StatusBadge status={status} label={statusLabel} />
        <span className="muted">{opened}</span>
      </p>
      <div className="button-row button-row--split">
        {sentFromBar ? (
          <a className="button button--secondary button--small" href={url} target="_blank" rel="noreferrer">
            預覽業主畫面
          </a>
        ) : (
          <LineShareLink className="button button--line button--small" message={messageWithLink(message, token)} needs={needs} onShared={onShared}>
            傳到 LINE
          </LineShareLink>
        )}
        <button type="button" className="button button--secondary button--small" onClick={handleCopy}>
          {copied ? '已複製連結' : '複製連結'}
        </button>
      </div>
      {copied === false && <p className="hint">這支手機不讓網頁複製，請長按下方連結複製：{url}</p>}
      {!sentFromBar && (
        <a className="sent-card__preview" href={url} target="_blank" rel="noreferrer">
          預覽業主畫面
        </a>
      )}
    </section>
  )
}

export default SentShareCard
