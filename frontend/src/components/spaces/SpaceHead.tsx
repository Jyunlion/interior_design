import { Link } from 'react-router'
import type { SpaceSheet } from '../../api/types.ts'
import { heightText, pingText } from '../../lib/spaceFacts.ts'
import { fromSpace } from '../../lib/spacePaths.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import type { SpreadPhoto } from '../../lib/proposalSpread.ts'
import type { SpaceGap } from '../../lib/spaceSheet.ts'
import LineShareLink from '../LineShareLink.tsx'
import PaintBand from '../PaintBand.tsx'
import '../../styles/proposal-board.css'
import RoomOutline from './RoomOutline.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'

const stripLength = 4
const outlineBox = { width: 200, height: 150 }

type PhotosProps = { photos: SpreadPhoto[]; onOpen: (at: number) => void }

export function SpaceHero({ photos, onOpen }: PhotosProps) {
  const [main, ...others] = photos
  const strip = others.slice(0, stripLength)
  const more = others.length - strip.length
  return (
    <div className="space-hero">
      <button type="button" className="space-hero__main" aria-label={`看大圖：${main.label}`} onClick={() => onOpen(0)}>
        <img src={screenUrl(photoUrl(main.item.photoId))} alt={main.label} draggable={false} style={{ backgroundImage: `url("${thumbUrl(photoUrl(main.item.photoId))}")` }} />
      </button>
      {strip.length > 0 && (
        <div className="space-hero__strip">
          {strip.map(({ item, label }, index) => (
            <button key={index} type="button" aria-label={`看大圖：${label}`} onClick={() => onOpen(index + 1)}>
              <img src={thumbUrl(photoUrl(item.photoId))} alt="" draggable={false} loading="lazy" />
              {more > 0 && index === strip.length - 1 && <span aria-hidden="true">+{more}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function SpaceBoards({ sheet }: { sheet: SpaceSheet }) {
  return sheet.boards.map((board) => (
    <div key={`${board.proposalId}-${board.name}`} className="space-board">
      {board.colors.length > 0 && <PaintBand colors={board.colors} label={`${sheet.name}配色`} />}
      <Link className="space-board__from" to={fromSpace(`/proposals/${board.proposalId}`, sheet.name)}>
        <span>
          {board.title}・{board.option}
        </span>
        {board.decided ? <span className="space-row__done">已選定</span> : <span className="space-open">還沒選定</span>}
      </Link>
      {board.description && <p className="space-board__text">{board.description}</p>}
    </div>
  ))
}

export function SpaceSize({ caseId, sheet }: { caseId: number; sheet: SpaceSheet }) {
  const to = fromSpace(`/cases/${caseId}/measurements`, sheet.name)
  const [room] = sheet.rooms
  if (!room) {
    return (
      <Link className="space-size space-size--none" to={to}>
        <span className="space-open">還沒量尺寸</span>
      </Link>
    )
  }
  const height = heightText(sheet.rooms)
  return (
    <Link className="space-size" to={to}>
      <span className="visually-hidden">
        丈量尺寸 長 {room.lengthCm}、寬 {room.widthCm} cm
      </span>
      <RoomOutline lengthCm={room.lengthCm} widthCm={room.widthCm} box={outlineBox} labelled />
      <span className="space-size__facts">
        <strong>{pingText(sheet.rooms)}</strong>
        {height ? <span>{height}</span> : <span className="space-open">沒填天花高</span>}
      </span>
    </Link>
  )
}

export function SpaceGaps({ space, gaps, settled, message }: { space: string; gaps: SpaceGap[]; settled: string; message: string }) {
  if (!settled && gaps.length === 0) {
    return null
  }
  return (
    <section className="space-gaps" aria-label={`${space}還沒定的`}>
      {(settled || message) && (
        <div className="space-gaps__head">
          <h2>{settled}</h2>
          {message && (
            <LineShareLink className="button button--line button--small" message={message} label={`傳 LINE：${space}目前的狀況`}>
              傳 LINE
            </LineShareLink>
          )}
        </div>
      )}
      {gaps.length > 0 && (
        <ul>
          {gaps.map(({ key, label, names, to }) => (
            <li key={key}>
              <Link to={fromSpace(to, space)}>
                <span className="space-gaps__label">{label}</span>
                <span className="space-gaps__names">{names.join('、')}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
