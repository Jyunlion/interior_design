import type { ReactNode } from 'react'
import { sentAtText } from '../../lib/linkOpens.ts'
import { useShareSending } from '../../lib/useShareSending.ts'
import TakeBackSent from '../TakeBackSent.tsx'

type Props = {
  token: string
  message: string
  lineTone: 'primary' | 'secondary' | 'elsewhere'
  lineLabel: string
  onShared: () => void
  sentAt?: string | null
  undoable: boolean
  together?: { count: number; onShow: () => void }
  children?: ReactNode
}

const toolShapes = {
  send: 'M20.5 3.5 10.5 13.5M20.5 3.5 14.5 20.5 10.5 13.5 3.5 9.5z',
  copy: 'M9 9h11v11H9zM5.5 15H4V4h11v1.5',
  look: 'M2.5 12C5 7.5 8 5.5 12 5.5s7 2 9.5 6.5C19 16.5 16 18.5 12 18.5S5 16.5 2.5 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
}

function ToolIcon({ shape }: { shape: keyof typeof toolShapes }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={toolShapes[shape]} />
    </svg>
  )
}

function RequestTools({ token, message, lineTone, lineLabel, onShared, sentAt: sentElsewhere, undoable, together, children }: Props) {
  const { url, lineUrl, copied, sentAt, onLine, copy, takeBack } = useShareSending({ token, message, sentElsewhere, onShared })
  const leads = !together && lineTone === 'primary' && !sentAt
  const lineWord = lineLabel.split('：')[0]
  const line = { href: lineUrl, target: '_blank', rel: 'noreferrer', 'aria-label': lineLabel, onClick: onLine }
  return (
    <>
      {leads && (
        <a className="button button--line button--block" {...line}>
          <ToolIcon shape="send" />
          {lineWord}
        </a>
      )}
      {children}
      <div className="stage-tools" role="group" aria-label="請款連結">
        {together && (
          <button type="button" className="button button--secondary stage-tools__tool" onClick={together.onShow}>
            <ToolIcon shape="send" />
            {together.count} 期同一則 ↑
          </button>
        )}
        {!together && !leads && lineTone !== 'elsewhere' && (
          <a className="button button--secondary stage-tools__tool" {...line}>
            <ToolIcon shape="send" />
            {lineWord}
          </a>
        )}
        {!together && (
          <button type="button" className="button button--secondary stage-tools__tool" onClick={copy}>
            <ToolIcon shape="copy" />
            {copied ? '已複製' : '複製文字'}
          </button>
        )}
        <a className="button button--secondary stage-tools__tool" href={url} target="_blank" rel="noreferrer">
          <ToolIcon shape="look" />
          預覽業主畫面
        </a>
      </div>
      {sentAt && undoable && (
        <div className="row stage-sent" role="status">
          <span>{sentAtText(sentAt)}</span>
          <TakeBackSent onTakeBack={takeBack} />
        </div>
      )}
    </>
  )
}

export default RequestTools
