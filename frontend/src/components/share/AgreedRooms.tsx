import { type ReactNode, useId, useState } from 'react'
import { thumbUrl } from '../../api/fileUrls.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import type { AgreedSpace } from '../../api/types.ts'
import { spaceSummary } from '../../lib/agreedDesign.ts'
import { roomPicture } from '../../lib/roomPictures.ts'
import { usePrinting } from '../../lib/usePrinting.ts'
import '../../styles/agreed-rooms.css'

type Props = { token: string; spaces: AgreedSpace[]; children: (space: AgreedSpace) => ReactNode }

function RoomCover({ token, space }: { token: string; space: AgreedSpace }) {
  const [photo] = space.selections.flatMap(({ photoIds }) => photoIds)
  if (photo) {
    return <img src={thumbUrl(sharePhotoUrl(token, photo))} alt="" loading="lazy" />
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={roomPicture(space.space)} />
    </svg>
  )
}

function AgreedRooms({ token, spaces, children }: Props) {
  const id = useId()
  const printing = usePrinting()
  const [opened, setOpened] = useState<string[]>(spaces.length === 1 ? [spaces[0].space] : [])

  function toggle(room: string) {
    setOpened((rooms) => (rooms.includes(room) ? rooms.filter((other) => other !== room) : [...rooms, room]))
  }

  return (
    <div className={`agreed-rooms${spaces.length === 1 ? ' agreed-rooms--one' : ''}`}>
      {spaces.map((space, index) => {
        const open = opened.includes(space.space)
        return (
          <section key={space.space} className="agreed-space" aria-label={space.space}>
            <h3 className="agreed-room">
              <button type="button" className="agreed-room__tile" aria-expanded={open} aria-controls={`${id}-${index}`} onClick={() => toggle(space.space)}>
                <span className="agreed-room__cover">
                  <RoomCover token={token} space={space} />
                </span>
                <span className="agreed-room__name">{space.space}</span>
                <span className="agreed-room__facts">{spaceSummary(space)}</span>
              </button>
            </h3>
            <div id={`${id}-${index}`} className="agreed-room__inside stack" hidden={!open && !printing}>
              {children(space)}
            </div>
          </section>
        )
      })}
    </div>
  )
}

export default AgreedRooms
