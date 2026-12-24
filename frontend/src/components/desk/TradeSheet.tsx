import { useId, useState } from 'react'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'
import { isComposing } from '../../lib/keyPress.ts'

type Props = { title: string; current: string; choices: string[]; onPick: (trade: string) => void; onClose: () => void }

function TradeSheet({ title, current, choices, onPick, onClose }: Props) {
  const sheet = useDialogKeys<HTMLDivElement>({ Escape: onClose })
  const [typed, setTyped] = useState('')
  const inputId = useId()

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label={`關閉${title}`} onClick={onClose} />
      <div ref={sheet} className="sheet sheet--short" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">{title}</h2>
          <button type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        <div className="trade-sheet__choices" role="group" aria-label="選工種">
          {choices.map((trade) => (
            <button key={trade} type="button" className={`chip-link${trade === current ? ' chip-link--active' : ''}`} aria-pressed={trade === current} onClick={() => onPick(trade)}>
              {trade}
            </button>
          ))}
        </div>
        <form
          className="trade-sheet__other"
          onSubmit={(event) => {
            event.preventDefault()
            if (typed.trim()) {
              onPick(typed.trim())
            }
          }}
        >
          <label className="field" htmlFor={inputId}>
            <span>其他工種</span>
          </label>
          <input
            id={inputId}
            className="input"
            value={typed}
            placeholder="例：鐵件"
            onKeyDown={(event) => {
              if (event.key === 'Enter' && isComposing(event.nativeEvent)) {
                event.preventDefault()
              }
            }}
            onChange={(event) => setTyped(event.target.value)}
          />
          <button type="submit" className="button button--primary" disabled={!typed.trim()}>
            使用
          </button>
        </form>
      </div>
    </>
  )
}

export default TradeSheet
