import { Link } from 'react-router'
import { photoUrl, thumbUrl } from '../../api/client.ts'
import { fittingScale } from '../../lib/roomOutline.ts'
import { pingAndHeight } from '../../lib/spaceFacts.ts'
import { spacePath } from '../../lib/spacePaths.ts'
import { missingText, settledText, thingCount, type SpaceView } from '../../lib/spaceSheet.ts'
import RoomOutline from './RoomOutline.tsx'

const outlineBox = { width: 92, height: 66 }

function SpaceCover({ view: { cover, sheet }, scale }: { view: SpaceView; scale: number }) {
  const [room] = sheet.rooms
  if (cover !== null) {
    return <img src={thumbUrl(photoUrl(cover))} alt="" loading="lazy" />
  }
  return room ? <RoomOutline lengthCm={room.lengthCm} widthCm={room.widthCm} box={outlineBox} scale={scale} /> : null
}

function SpaceList({ caseId, views }: { caseId: number; views: SpaceView[] }) {
  const scale = Math.min(...views.flatMap(({ sheet }) => sheet.rooms).map((room) => fittingScale(room, outlineBox)))
  return (
    <ul className="group space-list">
      {views.map((view) => {
        const { sheet, settled, total } = view
        const missing = missingText(view)
        const facts = sheet.kind === 'unplaced' ? `${thingCount(sheet)} 項沒寫空間` : pingAndHeight(sheet.rooms)
        return (
          <li key={sheet.name}>
            <Link className="space-card" to={spacePath(caseId, sheet.name)}>
              <span className="space-card__photo">
                <SpaceCover view={view} scale={scale} />
              </span>
              <span className="space-card__main">
                <span className="space-card__head">
                  <span className="space-card__name">{sheet.name}</span>
                  <span className={`space-card__settled${total > 0 && settled === total ? ' space-card__settled--all' : ''}`}>{settledText(view)}</span>
                </span>
                {facts && <span className="space-card__facts">{facts}</span>}
                {missing && <span className="space-card__missing">還差 {missing}</span>}
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

export default SpaceList
