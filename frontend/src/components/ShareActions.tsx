import { type ReactNode, useEffect, useRef, useState } from 'react'
import { revealPanel } from '../lib/reveal.ts'
import { wholeAmounts } from '../lib/format.ts'
import { useNothingUnsaved } from '../lib/unsavedEdits.ts'
import { hasGreeting } from '../lib/myWords.ts'
import { sentAtText } from '../lib/linkOpens.ts'
import { markLinkSent, takeBackLinkSent } from '../lib/sentLinks.ts'
import { copyText, lineShareUrl, messageWithLink, shareUrlAt } from '../lib/share.ts'
import TakeBackSent from './TakeBackSent.tsx'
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
  tracked?: boolean
  sentAt?: string | null
  undoable?: boolean
}

const lineLabelFirst = '傳到 LINE'

function ShareActions({ token, place = '', link, message, title = '連結已產生，傳給業主', onRevoke, previewLabel = '預覽業主畫面', onShared, extra, after, lineLabel = lineLabelFirst, lineTone = 'primary', reveal = false, onClose, tracked = true, sentAt: sentElsewhere, undoable = !onShared }: Props) {
  const [copiedMessage, setCopiedMessage] = useState('')
  const nothingUnsaved = useNothingUnsaved()
  const panel = useRef<HTMLDivElement>(null)
  const [sentHere, setSentHere] = useState({ message: '', at: '' })
  const url = link ?? (token ? shareUrlAt(token, place) : '')
  const fullMessage = token ? messageWithLink(message, token, place) : message

  const copied = copiedMessage === fullMessage
  const sentAt = sentElsewhere ?? (sentHere.message === fullMessage ? sentHere.at : '')

  useEffect(() => {
    if (reveal) {
      revealPanel(panel.current)
    }
  }, [reveal])

  function handleShared() {
    setSentHere({ message: fullMessage, at: new Date().toISOString() })
    if (token && tracked) {
      markLinkSent(token)
    }
    onShared?.()
  }

  async function takeBack() {
    if (token && tracked) {
      await takeBackLinkSent(token)
    }
    setSentHere({ message: '', at: '' })
  }

  async function handleCopy() {
    if (!nothingUnsaved()) {
      return
    }
    const done = await copyText(fullMessage)
    setCopiedMessage(done ? fullMessage : '')
    if (done) {
      handleShared()
    }
  }

  return (
    <div ref={panel} className={`share-actions${lineTone === 'primary' ? '' : ' share-actions--quiet'}`}>
      <div className="share-actions__head">
        <p className="share-actions__title" role="status">
          {sentAt && undoable ? sentAtText(sentAt) : title}
        </p>
        {sentAt && undoable && <TakeBackSent onTakeBack={takeBack} />}
        {!(sentAt && undoable) && hasGreeting(message) && <WordingLink crew={previewLabel.includes('師傅') || title.includes('師傅')} />}
      </div>
      {extra}
      {lineTone !== 'elsewhere' && (
        <a className={`button ${lineTone === 'primary' && !sentAt ? 'button--line' : 'button--secondary'} button--block share-actions__line`} href={lineShareUrl(fullMessage)} target="_blank" rel="noreferrer" onClick={(event) => nothingUnsaved(event) && handleShared()}>
          {sentAt && lineLabel === lineLabelFirst ? '再傳一次' : wholeAmounts(lineLabel)}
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
