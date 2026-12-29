import { useState } from 'react'
import { maxListSpace, wholeHome } from '../lib/clientList.ts'

function SpacePicker({ value, spaces, onChange }: { value: string | null; spaces: string[]; onChange: (space: string) => void }) {
  const [first] = useState(spaces)
  const listed = [...first.filter((space) => spaces.includes(space)), ...spaces.filter((space) => !first.includes(space))]
  const [typed, setTyped] = useState<string | null>(null)
  const custom = value !== null && (value === typed || !spaces.includes(value))

  function pick(space: string, typing: boolean) {
    setTyped(typing ? space : null)
    onChange(space)
  }

  return (
    <>
      {value === null && (
        <p className="need-spaces__ask" aria-hidden="true">
          哪一間？
        </p>
      )}
      <div className="chip-row need-spaces" role="group" aria-label="空間">
        {listed.map((space) => (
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
          <input className="input" maxLength={maxListSpace} value={value} placeholder={`例：書房，沒填就是${wholeHome}`} onChange={(e) => pick(e.target.value, true)} />
        </label>
      )}
    </>
  )
}

export default SpacePicker
