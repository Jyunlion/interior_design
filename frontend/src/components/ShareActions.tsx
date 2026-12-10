import { useState } from 'react'
import { copyText, lineShareUrl, shareUrl } from '../lib/share.ts'

type Props = {
  token: string
  message: string
  onRevoke?: () => void
}

function ShareActions({ token, message, onRevoke }: Props) {
  const [copied, setCopied] = useState(false)
  const url = shareUrl(token)
  const fullMessage = `${message}\n${url}`

  async function handleCopy() {
    setCopied(await copyText(fullMessage))
  }

  return (
    <div className="share-actions">
      <p className="share-actions__url">{url}</p>
      <div className="button-row">
        <a className="button button--line" href={lineShareUrl(fullMessage)} target="_blank" rel="noreferrer">
          傳到 LINE
        </a>
        <button type="button" className="button button--secondary" onClick={handleCopy}>
          {copied ? '已複製' : '複製文字'}
        </button>
        {onRevoke && (
          <button type="button" className="button button--danger-text" onClick={onRevoke}>
            停用連結
          </button>
        )}
      </div>
    </div>
  )
}

export default ShareActions
