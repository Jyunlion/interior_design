import { useLayoutEffect, useRef, useState } from 'react'
import { groupedMoney } from '../../lib/itemGrid.ts'

type Props = {
  label: string
  value: string
  placeholder?: string
  invalid: boolean
  describedBy?: string
  onChange: (text: string) => void
}

function MoneyCell({ label, value, placeholder, invalid, describedBy, onChange }: Props) {
  const [typing, setTyping] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const pressed = useRef(false)

  useLayoutEffect(() => {
    if (typing && !pressed.current) {
      input.current?.select()
    }
  }, [typing])

  return (
    <input
      ref={input}
      className="grid-cell grid-cell--number"
      inputMode="numeric"
      aria-label={label}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      autoComplete="off"
      value={typing ? value : groupedMoney(value)}
      placeholder={placeholder}
      onPointerDown={() => {
        pressed.current = true
      }}
      onFocus={() => setTyping(true)}
      onBlur={() => {
        pressed.current = false
        setTyping(false)
      }}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

export default MoneyCell
