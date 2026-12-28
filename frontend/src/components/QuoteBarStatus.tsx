import { type ReactNode, type Ref, useId, useState } from 'react'
import type { WrongCell } from '../lib/itemIssues.ts'
import { shortSaveStatus, type SaveState, saveStatusText } from '../lib/saveStatus.ts'
import type { MissingItemsState } from '../lib/useMissingItems.ts'
import '../styles/quote-bar.css'

type Props = {
  wrong: WrongCell[]
  missing: MissingItemsState
  overLimit: string
  onTrim: () => void
  notice: string
  save: { state: SaveState; dirty: boolean; stashedAt: Date | null }
  onJump: (cells: WrongCell[]) => void
  breakdown?: string
  noteRef?: Ref<HTMLDivElement>
  addRef?: Ref<HTMLDivElement>
}

function QuoteBarStatus({ wrong, missing, overLimit, onTrim, notice, save, onJump, breakdown, noteRef, addRef }: Props) {
  const [open, setOpen] = useState(false)
  const detailsId = useId()
  const failed = save.state.phase === 'failed'
  const fullStatus = saveStatusText(save.state, save.dirty, save.stashedAt)

  function leaveFor(go: () => void) {
    setOpen(false)
    go()
  }

  function hint(key: string, text: string, action: string, onClick: () => void): ReactNode {
    return (
      <button key={key} type="button" className="quote-bar__hint" onClick={() => leaveFor(onClick)}>
        <span>{text}</span>
        <span className="quote-bar__jump">{action} ›</span>
      </button>
    )
  }

  const unpriced = wrong.filter(({ text }) => text === '未填單價')
  const withoutQuantity = wrong.filter(({ text }) => text === '未填數量')
  const unread = wrong.length > unpriced.length + withoutQuantity.length

  const hints = [
    unread && hint('wrong', `還有 ${wrong.length} 格要改`, '去改', () => onJump(wrong)),
    !unread && unpriced.length > 0 && hint('unpriced', `還有 ${unpriced.length} 項未填單價`, '去填', () => onJump(unpriced)),
    !unread && withoutQuantity.length > 0 && hint('quantity', `還有 ${withoutQuantity.length} 項未填數量`, '去填', () => onJump(withoutQuantity)),
    overLimit && hint('limit', overLimit, '接著調', onTrim),
    !missing.seen && (missing.needed.length > 0 || missing.lessons.length > 0) && hint('missing', missing.main.length + missing.lessons.length > 0 ? missing.title : '還有常報的細項', '看一下', missing.open),
  ].filter(Boolean)

  return (
    <div className="quote-bar">
      {open && (
        <div id={detailsId} className="quote-bar__details" role="group" aria-label="報價狀態">
          {notice && <p>{notice}</p>}
          {hints}
          {breakdown && <p>{breakdown}</p>}
          {!failed && <p className="muted">{fullStatus}</p>}
        </div>
      )}
      {failed && (
        <p className="quote-bar__failed" role="alert">
          {fullStatus}
        </p>
      )}
      <div className="quote-bar__row">
        <div ref={addRef} className="quote-bar__add" />
        <div ref={noteRef} className="desk-note" />
        <div className="quote-bar__main">
          <span role="status" className={notice && !open ? 'quote-bar__notice' : 'visually-hidden'}>
            {!open && notice}
          </span>
          {!open && !notice && hints[0]}
        </div>
        <button type="button" className="quote-bar__save" aria-expanded={open} aria-controls={open ? detailsId : undefined} onClick={() => setOpen(!open)}>
          <span aria-live="polite">{shortSaveStatus(save.state, save.dirty)}</span>
          <span className="visually-hidden">，看完整狀態</span>
          <span aria-hidden="true">{open ? '▾' : '▴'}</span>
        </button>
      </div>
    </div>
  )
}

export default QuoteBarStatus
