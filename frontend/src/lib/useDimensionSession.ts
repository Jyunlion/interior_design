import { useCallback, useEffect, useRef, useState } from 'react'
import type { DimensionLine } from '../api/types.ts'
import { type KeptRecord, keepRecord, resumeRecord } from './keptRecord.ts'
import { keepMeasurePhoto, rememberMeasureSpace, type TakenPhoto } from './measureHandoff.ts'
import { loadPendingPhotos } from './pendingPhotos.ts'
import { changesFrom, type Drawing, type MeasureDraft, type WaitingPhoto } from './photoDimensions.ts'
import { screenUrl } from './photoSizes.ts'
import { photoScopeOf } from './quickDrafts.ts'
import { photoUrl } from '../api/fileUrls.ts'

type Held = { url: string; photoId?: number; before: DimensionLine[]; opened: Drawing; measurePhoto: boolean; record: Promise<KeptRecord> | null }

export type DimensionSession = {
  url: string
  photoId?: number
  measurePhoto: boolean
  opened: Drawing
  onlyHere: boolean
  change: (drawing: Drawing) => void
  finish: () => Promise<void>
}

function valueOf({ photoId, before, measurePhoto }: Held, drawing: Drawing): MeasureDraft {
  return { photoIds: photoId === undefined ? [] : [photoId], measurePhoto, ...changesFrom(before, drawing) }
}

export function useDimensionSession(target: { id: number; name: string }) {
  const [held, setHeld] = useState<Held | null>(null)
  const [onlyHere, setOnlyHere] = useState(false)
  const latest = useRef<Held | null>(null)

  const show = useCallback((next: Held | null) => {
    if (latest.current?.url.startsWith('blob:')) {
      URL.revokeObjectURL(latest.current.url)
    }
    latest.current = next
    setHeld(next)
    setOnlyHere(false)
  }, [])

  const letGo = useCallback((left: Held | null) => {
    void left?.record?.then((record) => (record.onPhone ? record.finish() : undefined))
  }, [])

  useEffect(
    () => () => {
      if (latest.current?.url.startsWith('blob:')) {
        URL.revokeObjectURL(latest.current.url)
      }
      letGo(latest.current)
    },
    [letGo],
  )

  function keep(next: Held, record: Promise<KeptRecord>) {
    next.record = record
    void record.then(({ onPhone }) => {
      if (latest.current === next) {
        setOnlyHere(!onPhone)
      }
    })
  }

  function openTaken({ photo, space, record }: TakenPhoto) {
    const next: Held = { url: URL.createObjectURL(photo), before: [], opened: { space, lines: [] }, measurePhoto: true, record: null }
    show(next)
    keep(next, record)
  }

  async function openFile(file: File, space: string) {
    rememberMeasureSpace(target.id, space)
    openTaken(await keepMeasurePhoto(target, file, space))
  }

  function openPhoto(photoId: number, opened: Drawing, measurePhoto: boolean) {
    show({ url: screenUrl(photoUrl(photoId)), photoId, before: opened.lines, opened, measurePhoto, record: null })
  }

  async function openWaiting({ draftId, space, lines }: WaitingPhoto): Promise<boolean> {
    const [record, [photo]] = await Promise.all([resumeRecord(draftId), loadPendingPhotos(photoScopeOf(draftId))])
    if (!record || !photo) {
      await record?.finish()
      return false
    }
    show({ url: URL.createObjectURL(photo.file), before: [], opened: { space, lines }, measurePhoto: true, record: Promise.resolve(record) })
    return true
  }

  function change(drawing: Drawing) {
    const now = latest.current
    if (!now) {
      return
    }
    rememberMeasureSpace(target.id, drawing.space)
    const value = valueOf(now, drawing)
    if (now.record) {
      void now.record.then((record) => record.change(value))
    } else {
      keep(now, keepRecord('measure', target, value))
    }
  }

  const session: DimensionSession | null = held && {
    url: held.url,
    photoId: held.photoId,
    measurePhoto: held.measurePhoto,
    opened: held.opened,
    onlyHere,
    change,
    finish: async () => (await held.record)?.finish(),
  }

  return {
    session,
    holding: () => latest.current !== null,
    openTaken,
    openFile,
    openPhoto,
    openWaiting,
    close: useCallback(() => {
      letGo(latest.current)
      show(null)
    }, [letGo, show]),
    drop: async () => {
      const left = latest.current
      show(null)
      await (await left?.record)?.drop()
    },
  }
}
