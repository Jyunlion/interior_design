import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { DimensionLine } from '../../api/types.ts'
import { useCaseRooms } from '../../lib/caseRooms.ts'
import { readRooms, type RoomsNow, writeRooms } from '../../lib/measurementFill.ts'
import { type MeasurementDraft, spaceNames } from '../../lib/measurements.ts'
import { type FilledRoom, filledText } from '../../lib/takeSize.ts'
import { useDimensionSession } from '../../lib/useDimensionSession.ts'
import DimensionEditor from './DimensionEditor.tsx'

export type MeasureInPlaceProps = {
  target: { id: number; name: string }
  photoId: number
  space: string
  lines: DimensionLine[]
  onDrawn: (photoId: number, lines: DimensionLine[]) => void
}

type Fill = { text: string; before: MeasurementDraft[]; phase: 'storing' | 'stored' | 'undone' }

function MeasureInPlace({ target, photoId, space, lines, onDrawn }: MeasureInPlaceProps) {
  const { session, openPhoto, close } = useDimensionSession(target)
  const { rooms } = useCaseRooms(target.id)
  const [now, setNow] = useState<RoomsNow | null>(null)
  const [fill, setFill] = useState<Fill | null>(null)
  const opened = useRef(false)

  const open = useEffectEvent(() => {
    if (!opened.current) {
      opened.current = true
      openPhoto(photoId, { space, lines }, false)
    }
  })

  useEffect(() => {
    open()
    readRooms(target.id).then(setNow, () => undefined)
  }, [target.id])

  async function store(drafts: MeasurementDraft[], next: Fill) {
    if (now) {
      setFill({ ...next, phase: 'storing' })
      setNow(await writeRooms(target.id, now, drafts))
      setFill(next)
    }
  }

  const take = (drafts: MeasurementDraft[], filled: FilledRoom) => void store(drafts, { text: filledText([filled]), before: now?.drafts ?? [], phase: 'stored' })

  if (session) {
    const spaces = [...new Set([...(now?.drafts.map(({ name }) => name.trim()) ?? []), ...rooms, session.opened.space, ...spaceNames])].filter(Boolean)
    return (
      <DimensionEditor
        session={{
          ...session,
          change: (drawing) => {
            session.change(drawing)
            onDrawn(photoId, drawing.lines)
          },
        }}
        spaces={spaces}
        drafts={now?.drafts ?? null}
        onTake={take}
        onRemovePhoto={() => Promise.resolve()}
        onClose={close}
      />
    )
  }
  if (!fill) {
    return null
  }
  if (fill.phase === 'undone') {
    return (
      <p className="hint" role="status">
        丈量已改回原本的，照片上的線還在
      </p>
    )
  }
  return (
    <div className="notice notice--action" role="status">
      <span>
        已帶入丈量：{fill.text}
        {fill.phase === 'stored' && now?.typed && (
          <>
            。還沒量齊，先留在這台裝置，<Link to={`/cases/${target.id}/measurements`}>到丈量補齊</Link>
          </>
        )}
      </span>
      <button type="button" className="button button--quiet button--small" aria-label="復原帶入丈量" disabled={fill.phase === 'storing'} onClick={() => void store(fill.before, { ...fill, phase: 'undone' })}>
        復原
      </button>
    </div>
  )
}

export default MeasureInPlace
