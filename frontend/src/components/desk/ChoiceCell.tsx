import { useState, type KeyboardEvent } from 'react'
import { foldText } from '../../lib/clientList.ts'
import { isComposing } from '../../lib/keyPress.ts'

type Props = {
  id: string
  label: string
  value: string
  choices: string[]
  placeholder?: string
  maxLength?: number
  invalid?: boolean
  describedBy?: string
  onChange: (text: string) => void
}

const shownChoices = 8

function ChoiceCell({ id, label, value, choices, placeholder, maxLength, invalid = false, describedBy, onChange }: Props) {
  const [offering, setOffering] = useState<'none' | 'all' | 'matching'>('none')
  const [active, setActive] = useState(-1)
  const wanted = foldText(value)
  const fitting = offering === 'none' ? [] : choices.filter((choice) => choice !== value && (offering === 'all' || foldText(choice).includes(wanted)))
  const offered = fitting.slice(0, shownChoices)
  const open = offered.length > 0
  const listId = `${id}-choices`

  function close() {
    setOffering('none')
    setActive(-1)
  }

  function pick(choice: string) {
    onChange(choice)
    close()
  }

  function keyDown(event: KeyboardEvent) {
    if (!open || event.altKey || isComposing(event.nativeEvent)) {
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive(active < 0 && step < 0 ? offered.length - 1 : (active + step + offered.length) % offered.length)
    } else if (event.key === 'Enter' && offered[active] !== undefined) {
      event.preventDefault()
      pick(offered[active])
    } else if (event.key === 'Escape') {
      event.preventDefault()
      close()
    }
  }

  return (
    <div className="choice-cell">
      <input
        className="grid-cell"
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        onClick={() => setOffering('all')}
        onBlur={close}
        onKeyDown={keyDown}
        onChange={(event) => {
          setActive(-1)
          setOffering('matching')
          onChange(event.target.value)
        }}
      />
      {open && (
        <ul id={listId} className="choice-cell__list" role="listbox" aria-label={label}>
          {offered.map((choice, index) => (
            <li key={choice} id={`${listId}-${index}`} role="option" aria-selected={index === active} className="choice-cell__option" onMouseDown={(event) => event.preventDefault()} onClick={() => pick(choice)}>
              {choice}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default ChoiceCell
