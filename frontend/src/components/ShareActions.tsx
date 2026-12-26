import { type ReactNode, useEffect, useRef, useState } from 'react'
import { revealPanel } from '../lib/reveal.ts'
import { wholeAmounts } from '../lib/format.ts'
import { useNothingUnsaved } from '../lib/unsavedEdits.ts'
import { hasGreeting } from '../lib/myWords.ts'
import { copyText, lineShareUrl, messageWithLink, shareUrlAt } from '../lib/share.ts'
import WordingLink from './WordingLink.tsx'

type Props = {
  token?: string
  place?: string
  link?: string
  message: string
  title?: string
  onRevoke?: () => void
  previewLabel?: string
  onShared?: () => void
  extra?: ReactNode
  after?: ReactNode
  lineLabel?: string
  lineTone?: 'primary' | 'secondary' | 'elsewhere'
  reveal?: boolean
  onClose?: () => void
}

function ShareActions({ token, place = '', link, message, title = '連結已產生，傳給業主', onRevoke, previewLabel = '預覽業主畫面', onShared, extra, after, lineLabel = '傳到 LINE', lineTone = 'primary', reveal = false, onClose }: Props) {
  const [copiedMessage, setCopiedMessage] = useState('')
  const nothingUnsaved = useNothingUnsaved()
  const panel = useRef<HTMLDivElement>(null)
  const url = link ?? (token ? shareUrlAt(token, place) : '')
  const fullMessage = token ? messageWithLink(message, token, place) : message

  const copied = copiedMessage === fullMessage

  useEffect(() => {
    if (reveal) {
      revealPanel(panel.current)
    }
  }, [reveal])

  async function handleCopy() {
    if (!nothingUnsaved()) {
      return
    }
    const done = await copyText(fullMessage)
    setCopiedMessage(done ? fullMessage : '')
    if (done) {
      onShared?.()
    }
  }

  return (
    <div ref={panel} className={`share-actions${lineTone === 'primary' ? '' : ' share-actions--quiet'}`}>
      <div className="share-actions__head">
        <p className="share-actions__title">{title}</p>
        {hasGreeting(message) && <WordingLink crew={previewLabel.includes('師傅') || title.includes('師傅')} />}
      </div>
      {extra}
      {lineTone !== 'elsewhere' && (
        <a className={`button ${lineTone === 'primary' ? 'button--line' : 'button--secondary'} button--block share-actions__line`} href={lineShareUrl(fullMessage)} target="_blank" rel="noreferrer" onClick={(event) => nothingUnsaved(event) && onShared?.()}>
          {wholeAmounts(lineLabel)}
        </a>
      )}
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={handleCopy}>
          {copied ? '已複製' : '複製文字'}
        </button>
        {url && (
          <a className="button button--secondary button--small" href={url} target="_blank" rel="noreferrer">
            {previewLabel}
          </a>
        )}
      </div>
      {after}
      {(onRevoke || onClose) && (
        <div className="share-actions__end">
          {onRevoke && (
            <button type="button" className="button button--danger-text button--small" onClick={onRevoke}>
              停用連結
            </button>
          )}
          {onClose && (
            <button type="button" className="button button--quiet button--small share-actions__close" onClick={onClose}>
              關閉
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export default ShareActions
