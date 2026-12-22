import { useState } from 'react'
import { maxListSpace, wholeHome } from '../lib/clientList.ts'

function SpacePicker({ value, spaces, onChange }: { value: string; spaces: string[]; onChange: (space: string) => void }) {
  const [custom, setCustom] = useState(!spaces.includes(value))

  function pick(space: string, typing: boolean) {
    setCustom(typing)
    onChange(space)
  }

  return (
    <>
      <div className="chip-row need-spaces" role="group" aria-label="空間">
        {spaces.map((space) => (
          <button
            key={space}
            type="button"
            className={`chip-link${!custom && value === space ? ' chip-link--active' : ''}`}
            aria-pressed={!custom && value === space}
            onClick={() => pick(space, false)}
          >
            {space}
          </button>
        ))}
        <button type="button" className={`chip-link${custom ? ' chip-link--active' : ''}`} aria-pressed={custom} onClick={() => pick('', true)}>
          其他空間
        </button>
      </div>
      {custom && (
        <label className="field">
          <span>空間名稱</span>
          <input className="input" maxLength={maxListSpace} value={value} placeholder={`例：書房，沒填就是${wholeHome}`} onChange={(e) => onChange(e.target.value)} />
        </label>
      )}
    </>
  )
}

export default SpacePicker
