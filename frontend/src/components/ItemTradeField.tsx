import { useEffect, useRef, useState, type FocusEvent } from 'react'
import '../styles/item-space-field.css'

type Props = {
  itemKey: string
  value: string
  choices: string[]
  inherited: boolean
  onChange: (trade: string) => void
}

function ItemTradeField({ itemKey, value, choices, inherited, onChange }: Props) {
  const current = value.trim()
  const [typing, setTyping] = useState(false)
  const custom = choices.length === 0 || typing || (current !== '' && !choices.includes(current))
  const inputId = `item-trade-${itemKey}`
  const picks = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const row = picks.current
    const active = row?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (row && active) {
      row.scrollLeft = active.offsetLeft - row.offsetLeft - (row.clientWidth - active.offsetWidth) / 2
    }
  }, [])

  function startTyping(event: FocusEvent<HTMLInputElement>) {
    setTyping(true)
    event.target.select()
  }

  function pick(trade: string) {
    setTyping(false)
    onChange(trade)
  }

  return (
    <div className={`item-space${inherited ? ' item-trade--inherited' : ''}`}>
      <label className="item-space__label" htmlFor={custom ? inputId : undefined}>
        工種
      </label>
      {inherited && <span className="item-trade__inherited">沿用上一項</span>}
      {choices.length > 0 && (
        <div ref={picks} className="unit-picks item-space__picks" role="group" aria-label="換工種">
          {choices.map((trade) => (
            <button
              key={trade}
              type="button"
              className={`chip-link${!typing && current === trade ? ' chip-link--active' : ''}`}
              aria-pressed={!typing && current === trade}
              onClick={() => pick(trade)}
            >
              {trade}
            </button>
          ))}
          <button type="button" className="chip-link" aria-pressed={custom} onClick={() => setTyping(true)}>
            其他
          </button>
        </div>
      )}
      {custom && (
        <input id={inputId} className="input item-space__input" value={value} autoFocus={typing} onFocus={startTyping} placeholder="拆除、水電、木作…" onChange={(event) => onChange(event.target.value)} />
      )}
    </div>
  )
}

export default ItemTradeField
