import { useId } from 'react'
import { includesTrade } from '../lib/crewDrawings.ts'
import { toggleTrade, type TradeTags } from '../lib/drawingTrades.ts'
import { tradeChoices } from '../lib/selectionTrades.ts'

type Props = { value: TradeTags; known: string[]; onChange: (tags: TradeTags) => void; label?: string; hint?: string }

function DrawingTradesField({
  value,
  known,
  onChange,
  label = '給哪些工種看（選填，可複選）',
  hint = '這些工種的師傅會先看到這張，其他工種點開才看得到；業主看不到工種。',
}: Props) {
  const inputId = useId()
  return (
    <div className="field">
      <label htmlFor={inputId}>{label}</label>
      <div className="chip-row" role="group" aria-label="工種快選">
        {tradeChoices(known).map((trade) => {
          const picked = includesTrade(value.picked, trade)
          return (
            <button
              key={trade}
              type="button"
              className={`chip-link${picked ? ' chip-link--active' : ''}`}
              aria-pressed={picked}
              onClick={() => onChange({ ...value, picked: toggleTrade(value.picked, trade) })}
            >
              {trade}
            </button>
          )
        })}
      </div>
      <input id={inputId} className="input" value={value.other} maxLength={60} placeholder="其他工種直接打，例：弱電、空調" onChange={(e) => onChange({ ...value, other: e.target.value })} />
      {hint && <p className="hint">{hint}</p>}
    </div>
  )
}

export default DrawingTradesField
