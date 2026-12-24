import { keepKeyboard } from '../lib/focus.ts'
import { spaceNames } from '../lib/measurements.ts'
import '../styles/measurements.css'

function SpaceNamePicks({ used, onPick }: { used: Set<string>; onPick: (name: string) => void }) {
  return (
    <div className="measure-names" role="group" aria-label="新增空間">
      {spaceNames.map((name) => (
        <button key={name} type="button" className={used.has(name) ? 'chip-link measure-names__used' : 'chip-link'} onMouseDown={keepKeyboard} onClick={() => onPick(name)}>
          {name}
        </button>
      ))}
      <button type="button" className="chip-link" onMouseDown={keepKeyboard} onClick={() => onPick('')}>
        其他
      </button>
    </div>
  )
}

export default SpaceNamePicks
