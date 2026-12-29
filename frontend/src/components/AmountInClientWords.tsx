import type { Ref } from 'react'

type Props = { noticeRef: Ref<HTMLDivElement>; words: string; onDrop: () => void; onKeep: () => void }

function AmountInClientWords({ noticeRef, words, onDrop, onKeep }: Props) {
  return (
    <div ref={noticeRef} role="group" aria-label="業主會讀到的金額" tabIndex={-1} className="notice notice--warning stack">
      <span>
        業主會讀到<strong>「{words}」</strong>，要留著嗎？
      </span>
      <div className="button-row">
        <button type="button" className="button button--secondary button--small" onClick={onDrop}>
          刪掉這句
        </button>
        <button type="button" className="button button--quiet button--small" onClick={onKeep}>
          留著給業主看
        </button>
      </div>
    </div>
  )
}

export default AmountInClientWords
