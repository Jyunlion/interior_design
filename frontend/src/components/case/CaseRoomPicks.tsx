import { useCaseRooms } from '../../lib/caseRooms.ts'
import { ownRoomsFirst } from '../../lib/roomOffers.ts'

type Props = { caseId: number; value: string; onPick: (space: string) => void }

function CaseRoomPicks({ caseId, value, onPick }: Props) {
  const { rooms, ready } = useCaseRooms(caseId)
  if (!ready) {
    return null
  }
  return (
    <div className="chip-row" role="group" aria-label="這案的空間">
      {ownRoomsFirst(rooms).map((space) => (
        <button key={space} type="button" className={`chip-link${value.trim() === space ? ' chip-link--active' : ''}`} aria-pressed={value.trim() === space} onClick={() => onPick(space)}>
          {space}
        </button>
      ))}
    </div>
  )
}

export default CaseRoomPicks
