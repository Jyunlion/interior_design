import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import { fittingScale } from '../../lib/roomOutline.ts'
import { pingAndHeight } from '../../lib/spaceFacts.ts'
import { spacePath } from '../../lib/spacePaths.ts'
import { decidedFirst, missingInShort, onlyNamed, settledText, thingCount, type SpaceView } from '../../lib/spaceSheet.ts'
import RoomOutline from './RoomOutline.tsx'
import SpaceTape from './SpaceTape.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'

const outlineBox = { width: 160, height: 120 }
const outlineMargin = 14
const drawnBox = { width: outlineBox.width - outlineMargin * 2, height: outlineBox.height - outlineMargin * 2 }

type ListProps = { caseId: number; views: SpaceView[] }

function SpaceCover({ view: { cover, sheet }, scale }: { view: SpaceView; scale: number }) {
  const [room] = sheet.rooms
  if (cover !== null) {
    return <img src={thumbUrl(photoUrl(cover))} alt="" loading="lazy" />
  }
  if (room) {
    return <RoomOutline lengthCm={room.lengthCm} widthCm={room.widthCm} box={outlineBox} scale={scale} />
  }
  const [colour] = sheet.boards.flatMap(({ colors }) => colors)
  return (
    <span className="space-plate" style={colour && ({ '--plate': colour.hex } as CSSProperties)}>
      <span>{sheet.name}</span>
    </span>
  )
}

function SpaceTile({ caseId, view, scale }: { caseId: number; view: SpaceView; scale: number }) {
  const { sheet, settled, total } = view
  const missing = missingInShort(view)
  const facts = pingAndHeight(sheet.rooms)
  const pictured = view.cover !== null || sheet.rooms.length > 0
  return (
    <Link className="space-tile" to={spacePath(caseId, sheet.name)}>
      <span className="space-tile__cover">
        <SpaceCover view={view} scale={scale} />
      </span>
      {pictured && <span className="space-tile__name">{sheet.name}</span>}
      {facts && <span className="space-tile__facts">{facts}</span>}
      <span className="space-tile__status">
        {total > 0 && <SpaceTape settled={settled} total={total} />}
        <span className={`space-tile__settled${total > 0 && settled === total ? ' space-tile__settled--all' : ''}`}>{settledText(view)}</span>
      </span>
      {missing && <span className="space-tile__missing">還差 {missing}</span>}
    </Link>
  )
}

function NamedSpaces({ caseId, views }: ListProps) {
  return (
    <ul className="group space-names" aria-label="其他空間">
      {views.map((view) => {
        const { sheet } = view
        return (
          <li key={sheet.name}>
            <Link className="space-name" to={spacePath(caseId, sheet.name)}>
              <span className="group__title">{sheet.name}</span>
              <span className="space-name__state">{sheet.kind === 'unplaced' ? `${thingCount(sheet)} 項沒寫空間` : settledText(view)}</span>
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function SpaceList({ caseId, views }: ListProps) {
  const pictured = decidedFirst(views.filter((view) => !onlyNamed(view)))
  const named = views.filter(onlyNamed)
  const scale = Math.min(...pictured.flatMap(({ sheet }) => sheet.rooms).map((room) => fittingScale(room, drawnBox)))
  return (
    <>
      {pictured.length > 0 && (
        <ul className="space-wall">
          {pictured.map((view) => (
            <li key={view.sheet.name}>
              <SpaceTile caseId={caseId} view={view} scale={scale} />
            </li>
          ))}
        </ul>
      )}
      {named.length > 0 && <NamedSpaces caseId={caseId} views={named} />}
    </>
  )
}

export default SpaceList
