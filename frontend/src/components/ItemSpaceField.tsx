import { useEffect, useRef, useState } from 'react'
import { maxItemSpace, unassignedSpace } from '../lib/itemSpaces.ts'
import '../styles/item-space-field.css'

type Props = {
  itemKey: string
  value: string
  choices: string[]
  onChange: (space: string) => void
}

function ItemSpaceField({ itemKey, value, choices, onChange }: Props) {
  const current = value.trim()
  const [typing, setTyping] = useState(false)
  const picks = useRef<HTMLDivElement>(null)
  const custom = choices.length === 0 || typing || (current !== '' && !choices.includes(current))
  const inputId = `item-space-${itemKey}`

  useEffect(() => {
    const row = picks.current
    const active = row?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (row && active) {
      row.scrollLeft = active.offsetLeft - row.offsetLeft - (row.clientWidth - active.offsetWidth) / 2
    }
  }, [])

  function pick(space: string) {
    setTyping(false)
    onChange(space)
  }

  return (
    <div className="item-space">
      <label className="item-space__label" htmlFor={custom ? inputId : undefined}>
        空間
      </label>
      {choices.length > 0 && (
        <div ref={picks} className="unit-picks item-space__picks" role="group" aria-label="選空間">
          {['', ...choices].map((space) => (
            <button
              key={space}
              type="button"
              className={`chip-link${!typing && current === space ? ' chip-link--active' : ''}`}
              aria-pressed={!typing && current === space}
              onClick={() => pick(space)}
            >
              {space || unassignedSpace}
            </button>
          ))}
          <button type="button" className="chip-link" aria-pressed={custom} onClick={() => setTyping(true)}>
            其他
          </button>
        </div>
      )}
      {custom && (
        <input
          id={inputId}
          className="input item-space__input"
          aria-label="空間名稱"
          value={value}
          maxLength={maxItemSpace}
          autoFocus={typing}
          placeholder="選填，例：主臥"
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  )
}

export default ItemSpaceField
