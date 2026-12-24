import { type FormEvent, useEffect, useRef, useState } from 'react'
import { looked, type WalkRoom } from '../../lib/punchWalk.ts'

type Props = { rooms: WalkRoom[]; current: string; onChoose: (room: string) => void }

const maxRoomName = 20

function stateOf(room: WalkRoom): string {
  return room.found > 0 ? `記了 ${room.found} 項` : looked(room) ? '沒問題' : '還沒看'
}

function RoomTape({ rooms, current, onChoose }: Props) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const shown = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    shown.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  }, [current])

  function add(event: FormEvent) {
    event.preventDefault()
    if (name.trim()) {
      onChoose(name.trim())
    }
    setAdding(false)
    setName('')
  }

  if (adding) {
    return (
      <form className="room-tape room-tape--adding" onSubmit={add}>
        <input autoFocus className="input" aria-label="空間名稱" placeholder="例：儲藏室" maxLength={maxRoomName} value={name} onChange={(event) => setName(event.target.value)} />
        <button type="submit" className="button button--primary">
          去這間
        </button>
      </form>
    )
  }
  return (
    <div className="room-tape" role="group" aria-label="空間">
      {rooms.map((room) => (
        <button key={room.name} ref={room.name === current ? shown : undefined} type="button" aria-pressed={room.name === current} aria-label={`${room.name}，${stateOf(room)}`} onClick={() => onChoose(room.name)}>
          <span>{room.name}</span>
          {looked(room) && <b>{room.found > 0 ? room.found : '✓'}</b>}
        </button>
      ))}
      <button type="button" aria-label="別的空間" onClick={() => setAdding(true)}>
        ＋
      </button>
    </div>
  )
}

export default RoomTape
