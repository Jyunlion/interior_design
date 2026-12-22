import { useRef, useState, type FocusEvent, type InputHTMLAttributes, type Ref } from 'react'
import { inWan } from '../lib/moneyInWan.ts'
import '../styles/money-input.css'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'className'> & {
  value: string
  onChange: (text: string) => void
  inputRef?: Ref<HTMLInputElement>
}

function MoneyInput({ value, onChange, inputRef, inputMode = 'numeric', onFocus, onBlur, ...input }: Props) {
  const [active, setActive] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const wan = active ? inWan(value) : ''

  function leave(event: FocusEvent) {
    if (!box.current?.contains(event.relatedTarget)) {
      setActive(false)
    }
  }

  function writeInWan() {
    onChange(wan)
    box.current?.querySelector('input')?.focus()
  }

  return (
    <div ref={box} className="money-input" onFocus={() => setActive(true)} onBlur={leave}>
      <input {...input} ref={inputRef} className="input" inputMode={inputMode} value={value} onChange={(event) => onChange(event.target.value)} onFocus={onFocus} onBlur={onBlur} />
      {wan && (
        <button type="button" className="button button--secondary money-input__wan" aria-label={`萬：改成 ${wan}`} onPointerDown={(event) => event.preventDefault()} onMouseDown={(event) => event.preventDefault()} onClick={writeInWan}>
          萬
        </button>
      )}
    </div>
  )
}

export default MoneyInput
