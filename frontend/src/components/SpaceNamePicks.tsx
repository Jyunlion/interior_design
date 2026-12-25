import { keepKeyboard } from '../lib/focus.ts'
import { ownRoomsFirst } from '../lib/roomOffers.ts'
import '../styles/measurements.css'

function SpaceNamePicks({ rooms, used, onPick }: { rooms: string[]; used: Set<string>; onPick: (name: string) => void }) {
  return (
    <div className="measure-names" role="group" aria-label="新增空間">
      {ownRoomsFirst(rooms).map((name) => (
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
