import type { SelectionSeenInput } from '../../api/types.ts'
import { priceUnits } from '../../lib/showroom.ts'
import type { useFieldError } from '../../lib/useFieldError.ts'
import ErrorText from '../ErrorText.tsx'
import MoneyInput from '../MoneyInput.tsx'
import SeenBy from '../SeenBy.tsx'

export type TagWords = Omit<SelectionSeenInput, 'price'> & { price: string }

type Props = {
  value: TagWords
  stops: string[]
  field: ReturnType<typeof useFieldError<'price'>>
  fixedSpec?: boolean
  onChange: (change: Partial<TagWords>) => void
}

const longestSpec = 200
const longestUnit = 10

function TagFields({ value, stops, field, fixedSpec = false, onChange }: Props) {
  const shops = [...new Set([...stops, value.vendor].filter(Boolean))]
  const units = [...new Set([...priceUnits, value.unit].filter(Boolean))]
  return (
    <>
      {!fixedSpec && (
        <label className="field">
          <span>型號</span>
          <input className="input" placeholder="拍到標籤可以先空著" value={value.spec} maxLength={longestSpec} autoComplete="off" enterKeyHint="next" onChange={(event) => onChange({ spec: event.target.value })} />
        </label>
      )}
      <div className="field">
        <span>
          標價
          <SeenBy who="me" />
        </span>
        <div className="showroom-price">
          <MoneyInput
            aria-label="標價（NT$）"
            placeholder="可空白"
            value={value.price}
            onChange={(price) => {
              field.clear('price')
              onChange({ price })
            }}
            {...field.control('price')}
          />
          <span aria-hidden="true">／</span>
          <input className="input" aria-label="標價的單位" placeholder="單位" value={value.unit} maxLength={longestUnit} autoComplete="off" onChange={(event) => onChange({ unit: event.target.value })} />
        </div>
        <ErrorText message={field.message('price')} id={field.errorId('price')} />
        <div className="chip-row" role="group" aria-label="標價的單位快選">
          {units.map((unit) => (
            <button key={unit} type="button" className={`chip-link${value.unit === unit ? ' chip-link--active' : ''}`} aria-pressed={value.unit === unit} onClick={() => onChange({ unit: value.unit === unit ? '' : unit })}>
              {unit}
            </button>
          ))}
        </div>
      </div>
      {shops.length > 1 && (
        <div className="field">
          <span>在哪家看到</span>
          <div className="chip-row" role="group" aria-label="在哪家看到">
            {shops.map((shop) => (
              <button key={shop} type="button" className={`chip-link${value.vendor === shop ? ' chip-link--active' : ''}`} aria-pressed={value.vendor === shop} onClick={() => onChange({ vendor: value.vendor === shop ? '' : shop })}>
                {shop}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

export default TagFields
