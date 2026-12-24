import { useState, type Ref } from 'react'

type Props = {
  label: string
  value: string
  choices: string[]
  ready: boolean
  placeholder: string
  matches: (choice: string, value: string) => boolean
  firstChip?: Ref<HTMLButtonElement>
  onChange: (value: string) => void
}

function ChipField({ label, value, choices, ready, placeholder, matches, firstChip, onChange }: Props) {
  const [typing, setTyping] = useState(false)
  const listed = value.trim() === '' || choices.some((choice) => matches(choice, value))
  const open = typing || (ready && !listed)

  return (
    <div className="field">
      <span>{label}</span>
      <div className="chip-field" role="group" aria-label={`選${label}`}>
        {ready &&
          choices.map((choice, index) => {
            const picked = matches(choice, value)
            return (
              <button
                key={choice}
                ref={index === 0 ? firstChip : undefined}
                type="button"
                className={`chip-link${picked ? ' chip-link--active' : ''}`}
                aria-pressed={picked}
                onClick={() => {
                  setTyping(false)
                  onChange(picked ? '' : choice)
                }}
              >
                {choice}
              </button>
            )
          })}
        <button type="button" className="chip-link chip-field__other" aria-expanded={open} aria-label={`其他${label}`} onClick={() => setTyping(true)}>
          其他
        </button>
      </div>
      {open && <input autoFocus={typing} className="input" aria-label={label} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} />}
    </div>
  )
}

export default ChipField
