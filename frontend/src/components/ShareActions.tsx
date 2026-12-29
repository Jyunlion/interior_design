import { type ReactNode, useEffect, useRef } from 'react'
import { revealPanel } from '../lib/reveal.ts'
import { wholeAmounts } from '../lib/format.ts'
import { useShareSending } from '../lib/useShareSending.ts'
import { hasGreeting } from '../lib/myWords.ts'
import { sentAtText } from '../lib/linkOpens.ts'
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

function ShareActions({ token, place, link, message, title = '連結已產生，傳給業主', onRevoke, previewLabel = '預覽業主畫面', onShared, extra, after, lineLabel = lineLabelFirst, lineTone = 'primary', reveal = false, onClose, tracked, sentAt: sentElsewhere, undoable = !onShared }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  const { url, lineUrl, copied, sentAt, onLine, copy, takeBack } = useShareSending({ token, place, link, message, tracked, sentElsewhere, onShared })

  useEffect(() => {
    if (reveal) {
      revealPanel(panel.current)
    }
  }, [reveal])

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
        <a className={`button ${lineTone === 'primary' && !sentAt ? 'button--line' : 'button--secondary'} button--block share-actions__line`} href={lineUrl} target="_blank" rel="noreferrer" onClick={onLine}>
          {sentAt && lineLabel === lineLabelFirst ? '再傳一次' : wholeAmounts(lineLabel)}
        </a>
      )}
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={copy}>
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
