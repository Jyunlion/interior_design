import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { thumbOf } from '../../api/plans.ts'
import { drawingAnchor, drawingPath } from '../../lib/drawingUpdates.ts'
import type { DocumentGroup } from '../../lib/documents.ts'
import { fillPicture } from '../../lib/drawingPicture.ts'
import type { SheetStatus } from '../../lib/drawingStatus.ts'
import { formatNearDate } from '../../lib/format.ts'
import { documentFileUrl } from '../../api/fileUrls.ts'

type Props = { sheet: DocumentGroup; status: SheetStatus | null }

function useTilePicture({ latest }: DocumentGroup) {
  const frame = useRef<HTMLSpanElement>(null)
  const [filled, setFilled] = useState({ id: 0, picture: '' })
  const { id, caseId, groupId, preview = '' } = latest
  const missing = preview === ''

  useEffect(() => {
    if (!missing || !frame.current || typeof IntersectionObserver !== 'function') {
      return undefined
    }
    let wanted = false
    let asked = false
    const observer = new IntersectionObserver((entries) => {
      wanted = entries.some(({ isIntersecting }) => isIntersecting)
      if (wanted && !asked) {
        asked = true
        fillPicture({ id, caseId, groupId }, () => {
          asked = wanted
          return wanted
        })
          .then((picture) => picture && setFilled({ id, picture }))
          .catch(() => undefined)
      }
    })
    observer.observe(frame.current)
    return () => {
      wanted = false
      observer.disconnect()
    }
  }, [missing, id, caseId, groupId])

  return { frame, picture: preview || (filled.id === id ? filled.picture : '') }
}

function SheetTile({ sheet, status }: Props) {
  const { latest } = sheet
  const { frame, picture } = useTilePicture(sheet)
  const [broken, setBroken] = useState('')
  return (
    <li id={drawingAnchor(latest.groupId)} className="sheet-tile">
      <Link className="sheet-tile__link" to={drawingPath(latest.caseId, latest.groupId)} state={{ fromCabinet: true }}>
        <span ref={frame} className="sheet-tile__picture">
          {picture && picture !== broken ? <img src={thumbOf(documentFileUrl(latest.id), picture)} alt="" loading="lazy" onError={() => setBroken(picture)} /> : <span aria-hidden="true">{latest.contentType === 'application/pdf' ? 'PDF' : '圖'}</span>}
        </span>
        <span className="sheet-tile__title">{latest.title}</span>
        <span className="sheet-tile__facts">
          <span>第 {latest.version} 版</span>
          {status ? <span className={`drawing-state drawing-state--${status.tone}`}>{status.text}</span> : <span>{formatNearDate(latest.createdAt)}</span>}
        </span>
      </Link>
    </li>
  )
}

export default SheetTile
