import { useId } from 'react'
import { tradeChoices } from '../lib/selectionTrades.ts'
import { sameTrade } from '../lib/tradeKey.ts'

type Props = { value: string; scheduled: string[]; onChange: (trade: string) => void }

function SelectionTradeField({ value, scheduled, onChange }: Props) {
  const inputId = useId()
  return (
    <div className="field">
      <label htmlFor={inputId}>給哪個工種看（選填）</label>
      <div className="chip-row" role="group" aria-label="工種快選">
        {tradeChoices(scheduled).map((trade) => (
          <button
            key={trade}
            type="button"
            className={`chip-link${sameTrade(value, trade) ? ' chip-link--active' : ''}`}
            aria-pressed={sameTrade(value, trade)}
            onClick={() => onChange(sameTrade(value, trade) ? '' : trade)}
          >
            {trade}
          </button>
        ))}
      </div>
      <input id={inputId} className="input" value={value} maxLength={30} placeholder="其他工種直接打" onChange={(e) => onChange(e.target.value)} />
      <p className="hint">業主確認後會出現在這個工種的師傅連結；沒選就不給師傅看。</p>
    </div>
  )
}

export default SelectionTradeField
