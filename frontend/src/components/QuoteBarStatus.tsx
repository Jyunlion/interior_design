import { type ReactNode, useId, useState } from 'react'
import type { UnpricedEntry } from '../lib/items.ts'
import { shortSaveStatus, type SaveState, saveStatusText } from '../lib/saveStatus.ts'
import type { MissingItemsState } from '../lib/useMissingItems.ts'
import '../styles/quote-bar.css'

type Props = {
  unpriced: UnpricedEntry[]
  withoutQuantity: UnpricedEntry[]
  missing: MissingItemsState
  notice: string
  save: { state: SaveState; dirty: boolean; stashedAt: Date | null }
  onJump: (key: string, field: 'unitPrice' | 'quantity') => void
}

function QuoteBarStatus({ unpriced, withoutQuantity, missing, notice, save, onJump }: Props) {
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

  const hints = [
    unpriced.length > 0 && hint('unpriced', `還有 ${unpriced.length} 項未填單價`, '去填', () => onJump(unpriced[0].key, 'unitPrice')),
    withoutQuantity.length > 0 && hint('quantity', `還有 ${withoutQuantity.length} 項未填數量`, '去填', () => onJump(withoutQuantity[0].key, 'quantity')),
    !missing.seen && missing.needed.length > 0 && hint('missing', missing.main.length > 0 ? missing.title : '還有常報的細項', '看一下', missing.open),
  ].filter(Boolean)

  return (
    <div className="quote-bar">
      {open && (
        <div id={detailsId} className="quote-bar__details" role="group" aria-label="報價狀態">
          {notice && <p>{notice}</p>}
          {hints}
          {!failed && <p className="muted">{fullStatus}</p>}
        </div>
      )}
      {failed && (
        <p className="quote-bar__failed" role="alert">
          {fullStatus}
        </p>
      )}
      <div className="quote-bar__row">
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
