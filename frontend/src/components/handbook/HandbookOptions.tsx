import type { HandbookChoices, HandbookPart } from '../../api/types.ts'
import { type BookRoom, handbookParts, partsIn, toggled } from '../../lib/handbook.ts'

type Props = { rooms: BookRoom[]; hasOpen: boolean; hasNeeds: boolean; choices: HandbookChoices; onChange: (choices: HandbookChoices) => void }

function Chip({ name, on, onToggle }: { name: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`chip-link${on ? ' chip-link--active' : ''}`} aria-pressed={on} onClick={onToggle}>
      {name}
    </button>
  )
}

function HandbookOptions({ rooms, hasOpen, hasNeeds, choices, onChange }: Props) {
  const { hiddenParts, hiddenRooms, withOpen, withNeeds = false } = choices
  const nameOf = (part: HandbookPart) => handbookParts.find((one) => one.part === part)?.name ?? ''
  return (
    <div className="book-options">
      <h2>內容</h2>
      <div className="chip-row" role="group" aria-label="放哪些內容">
        {partsIn(rooms).map((part) => (
          <Chip key={part} name={nameOf(part)} on={!hiddenParts.includes(part)} onToggle={() => onChange({ ...choices, hiddenParts: toggled(hiddenParts, part) })} />
        ))}
      </div>
      <h2>空間</h2>
      <div className="chip-row" role="group" aria-label="放哪些空間">
        {rooms.map(({ key, name }) => (
          <Chip key={key} name={name} on={!hiddenRooms.includes(key)} onToggle={() => onChange({ ...choices, hiddenRooms: toggled(hiddenRooms, key) })} />
        ))}
      </div>
      {hasNeeds && (
        <label className="checkbox">
          <input type="checkbox" checked={withNeeds} onChange={() => onChange({ ...choices, withNeeds: !withNeeds })} />
          <span>附上業主的需求，寫明做在哪裡</span>
        </label>
      )}
      {hasOpen && (
        <label className="checkbox">
          <input type="checkbox" checked={withOpen} onChange={() => onChange({ ...choices, withOpen: !withOpen })} />
          <span>還沒定的也印一頁</span>
        </label>
      )}
    </div>
  )
}

export default HandbookOptions
