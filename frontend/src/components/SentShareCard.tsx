import { useState } from 'react'
import { copyText, lineShareUrl, messageWithLink, shareUrl } from '../lib/share.ts'
import StatusBadge from './StatusBadge.tsx'

type Props = {
  token: string
  message: string
  opened: string
  statusLabel?: string
}

function SentShareCard({ token, message, opened, statusLabel }: Props) {
  const [copied, setCopied] = useState<boolean | null>(null)
  const url = shareUrl(token)

  async function handleCopy() {
    setCopied(await copyText(url))
  }

  return (
    <section className="sent-card" aria-label="業主連結">
      <p className="sent-card__status">
        <StatusBadge status="sent" label={statusLabel} />
        <span className="muted">{opened}</span>
      </p>
      <div className="button-row button-row--split">
        <a className="button button--line button--small" href={lineShareUrl(messageWithLink(message, token))} target="_blank" rel="noreferrer">
          傳到 LINE
        </a>
        <button type="button" className="button button--secondary button--small" onClick={handleCopy}>
          {copied ? '已複製連結' : '複製連結'}
        </button>
      </div>
      {copied === false && <p className="hint">這支手機不讓網頁複製，請長按下方連結複製：{url}</p>}
      <a className="sent-card__preview" href={url} target="_blank" rel="noreferrer">
        預覽業主畫面
      </a>
    </section>
  )
}

export default SentShareCard
