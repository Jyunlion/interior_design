import { useContext, useEffect, useEffectEvent, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import ErrorText from './ErrorText.tsx'
import PhotoMarkup from './PhotoMarkup.tsx'
import TileIcon from './TileIcon.tsx'
import UndoNotice from './UndoNotice.tsx'
import { DimensionsContext } from '../lib/dimensionContext.ts'
import { shrinkPhoto } from '../lib/photoResize.ts'
import { uploadRetryDelays, useOnline, waitForRetry } from '../lib/network.ts'
import { type PickOrder, placeByPick } from '../lib/pickOrder.ts'
import { deletePendingPhoto, loadPendingPhotos, savePendingPhoto } from '../lib/pendingPhotos.ts'
import { photosApi } from '../api/photos.ts'
import { photoUrl, thumbUrl } from '../api/fileUrls.ts'
import { errorMessage, isRetryableError } from '../api/request.ts'
import '../styles/photo-sources.css'

export type PhotoIdsChange = (current: number[]) => number[]
export type PickPlace = (current: number[]) => number

type Props = {
  caseId?: number
  upload?: (file: File) => Promise<{ id: number }>
  srcFor?: (id: number) => string
  photoIds?: number[]
  onChange?: (change: PhotoIdsChange) => void
  onUploaded?: (photoId: number, placeIn: PickPlace) => void
  onPendingChange?: (pending: number) => void
  disabled?: boolean
  full?: boolean
  max?: number
  addLabel?: string
  inputLabel?: string
  alt?: string
  markup?: boolean
  persistKey?: string
  initialFiles?: File[]
  takeChosen?: () => File[]
  waitingAction?: string
  saveFirst?: boolean
  tiles?: ReactNode
  gridClass?: string
  camera?: boolean
  startTiles?: (onFiles: (files: File[]) => void) => ReactNode
}

const noPhotos: number[] = []
const noFiles: File[] = []

const nothingRemoved = { label: '', removals: 0, restore: () => {} }

type UploadStatus = 'uploading' | 'waiting' | 'failed'

type PendingUpload = {
  key: number
  name: string
  preview: string
  status: UploadStatus
  retryable: boolean
  message: string
  kept: boolean
}

const statusLabels: Record<UploadStatus, string> = {
  uploading: '上傳中…',
  waiting: '等待重試',
  failed: '上傳失敗',
}

function photoLabel(index: number): string {
  return `照片 ${index + 1}`
}

function previewOf(file: File): string {
  return typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : ''
}

function releasePreview(preview: string) {
  if (preview && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(preview)
  }
}

function PhotoUploader({
  caseId,
  upload,
  srcFor = photoUrl,
  photoIds = noPhotos,
  onChange,
  onUploaded,
  onPendingChange,
  disabled = false,
  full: noMore = false,
  max = Infinity,
  addLabel = '加入照片',
  inputLabel,
  alt = '已上傳照片',
  markup = upload === undefined,
  persistKey,
  initialFiles = noFiles,
  takeChosen,
  waitingAction = '儲存',
  saveFirst = false,
  tiles,
  gridClass = 'photo-grid',
  camera = false,
  startTiles,
}: Props) {
  const { carry } = useContext(DimensionsContext)
  const send = upload ?? ((file: File) => photosApi.uploadPhoto(caseId ?? 0, file))
  const [pending, setPending] = useState<PendingUpload[]>([])
  const [preparing, setPreparing] = useState(initialFiles.length)
  const [restoring, setRestoring] = useState(Boolean(persistKey))
  const [marking, setMarking] = useState<number | null>(null)
  const [removed, setRemoved] = useState(nothingRemoved)
  const [leftOut, setLeftOut] = useState(0)
  const online = useOnline()
  const files = useRef(new Map<number, File>())
  const nextKey = useRef(1)
  const picks = useRef<PickOrder>(new Map())
  const lastTurn = useRef(Promise.resolve())
  const lifetime = useRef(new AbortController())
  const wakers = useRef(new Map<number, () => void>())
  const keptIds = useRef(new Map<number, Promise<number | null>>())
  const savedHere = useRef<Promise<number | null>[]>([])
  const previews = useRef(new Map<number, string>())
  const startedWith = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    lifetime.current = controller
    const stored = files.current
    const shown = previews.current
    return () => {
      controller.abort()
      stored.clear()
      shown.forEach(releasePreview)
      shown.clear()
    }
  }, [])

  const restore = useEffectEvent((photos: { id: number; name: string; file: File }[]) => {
    const added = photos.map((photo) => track(nextKey.current++, photo.name, photo.file, Promise.resolve(photo.id)))
    setPending((current) => [...added, ...current])
    added.forEach((item) => void attempt(item.key))
  })

  useEffect(() => {
    if (!persistKey) {
      return
    }
    let active = true
    void loadPendingPhotos(persistKey).then(async (photos) => {
      const own = new Set(await Promise.all(savedHere.current))
      const earlier = photos.filter(({ id }) => !own.has(id))
      if (!active) {
        return
      }
      setRestoring(false)
      if (earlier.length > 0) {
        restore(earlier)
      }
    })
    return () => {
      active = false
    }
  }, [persistKey])

  const addChosen = useEffectEvent(() => {
    const chosen = takeChosen?.() ?? []
    if (chosen.length > 0) {
      void add(chosen)
    }
  })

  useEffect(() => addChosen(), [])
  const enqueueInitial = useEffectEvent(() => void enqueue(initialFiles))

  useEffect(() => {
    if (initialFiles.length > 0 && !startedWith.current) {
      startedWith.current = true
      enqueueInitial()
    }
  }, [initialFiles])

  const waiting = pending.length + preparing
  const room = Math.max(0, max - photoIds.length - waiting)
  const full = noMore || room === 0
  useEffect(() => {
    if (!restoring) {
      onPendingChange?.(waiting)
    }
  }, [waiting, restoring, onPendingChange])

  function update(key: number, change: Partial<PendingUpload>) {
    setPending((current) => current.map((item) => (item.key === key ? { ...item, ...change } : item)))
  }

  function track(key: number, name: string, file: File, kept: Promise<number | null> | null): PendingUpload {
    const preview = previewOf(file)
    files.current.set(key, file)
    previews.current.set(key, preview)
    if (kept) {
      keptIds.current.set(key, kept)
    }
    return { key, name, preview, status: 'uploading', retryable: true, message: '', kept: kept !== null }
  }

  function forget(key: number) {
    const kept = keptIds.current.get(key)
    keptIds.current.delete(key)
    void kept?.then((id) => (id === null ? undefined : deletePendingPhoto(id)))
  }

  function finish(key: number) {
    files.current.delete(key)
    wakers.current.get(key)?.()
    forget(key)
    releasePreview(previews.current.get(key) ?? '')
    previews.current.delete(key)
    setPending((current) => current.filter((item) => item.key !== key))
  }

  async function sleep(key: number, delay: number | null) {
    const wake = new AbortController()
    wakers.current.set(key, () => wake.abort())
    await waitForRetry(delay, [lifetime.current.signal, wake.signal])
    wakers.current.delete(key)
  }

  function retry(key: number) {
    const wake = wakers.current.get(key)
    if (wake) {
      wake()
    } else {
      void attempt(key)
    }
  }

  async function sendInTurn(file: File) {
    const turn = lastTurn.current
    const sending = turn.then(() => {
      lifetime.current.signal.throwIfAborted()
      return send(file)
    })
    lastTurn.current = sending.then(
      () => undefined,
      () => undefined,
    )
    return sending
  }

  async function attempt(key: number) {
    const signal = lifetime.current.signal
    for (let tries = 0; ; tries++) {
      const file = files.current.get(key)
      if (!file || signal.aborted) {
        return
      }
      update(key, { status: 'uploading', message: '' })
      try {
        const photo = await sendInTurn(file)
        if (signal.aborted) {
          return
        }
        picks.current.set(photo.id, key)
        const placeIn: PickPlace = (current) => placeByPick(current, picks.current, photo.id)
        onUploaded?.(photo.id, placeIn)
        onChange?.((current) => current.toSpliced(placeIn(current), 0, photo.id))
        finish(key)
        return
      } catch (failure) {
        if (signal.aborted) {
          return
        }
        const retryable = isRetryableError(failure)
        const message = errorMessage(failure)
        if (!retryable) {
          update(key, { status: 'failed', retryable, message })
          return
        }
        if (tries < uploadRetryDelays.length) {
          update(key, { status: 'waiting', retryable, message })
          await sleep(key, uploadRetryDelays[tries])
        } else {
          update(key, { status: 'failed', retryable, message })
          await sleep(key, null)
          tries = -1
        }
      }
    }
  }

  function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (chosen.length > 0) {
      choose(chosen)
    }
  }

  function choose(chosen: File[]) {
    forgetRemoved()
    setLeftOut(Math.max(0, chosen.length - room))
    void add(chosen.slice(0, room))
  }

  function add(chosen: File[]) {
    setPreparing((count) => count + chosen.length)
    return enqueue(chosen)
  }

  async function enqueue(chosen: File[]) {
    const keys = chosen.map(() => nextKey.current++)
    const added = await Promise.all(
      chosen.map(async (original, index) => {
        const file = await shrinkPhoto(original)
        const kept = persistKey ? savePendingPhoto(persistKey, original.name, file) : null
        if (kept) {
          savedHere.current.push(kept)
        }
        return { item: track(keys[index], original.name, file, kept), kept }
      }),
    )
    setPreparing((count) => count - chosen.length)
    setPending((current) => [...current, ...added.map(({ item }) => ({ ...item, kept: false }))])
    added.forEach(({ item, kept }) => {
      void kept?.then((id) => {
        if (id !== null) {
          update(item.key, { kept: true })
        }
      })
      void attempt(item.key)
    })
  }

  function forgetRemoved() {
    setRemoved(({ removals }) => ({ ...nothingRemoved, removals }))
  }

  function offerUndo(label: string, restore: () => void) {
    setLeftOut(0)
    setRemoved(({ removals }) => ({ label, removals: removals + 1, restore }))
  }

  function removePhoto(id: number, index: number) {
    onChange?.((current) => current.filter((other) => other !== id))
    offerUndo(photoLabel(index), () => onChange?.((current) => (current.includes(id) ? current : current.toSpliced(index, 0, id))))
  }

  function removePending({ key, name }: PendingUpload) {
    const file = files.current.get(key)
    finish(key)
    if (file) {
      offerUndo(`照片 ${name}`, () => void add([file]))
    }
  }

  const removal = {
    removedLabel: disabled || full ? '' : removed.label,
    removals: removed.removals,
    undo: () => {
      removed.restore()
      forgetRemoved()
    },
  }
  const starting = startTiles !== undefined && photoIds.length + waiting === 0
  const failed = pending.filter((item) => item.status === 'failed').length
  const busy = pending.length - failed
  const allKept = pending.every((item) => item.kept)

  return (
    <div className="stack">
      <div className={gridClass} hidden={starting}>
        {tiles}
        {!tiles && photoIds.map((id, index) => (
          <figure key={id} className="photo-grid__item">
            <img src={thumbUrl(srcFor(id))} alt={alt} loading="lazy" />
            {!disabled && (
              <span className="photo-grid__actions">
                {markup && (
                  <button type="button" className="button button--small button--quiet" onClick={() => setMarking(id)}>
                    標註
                  </button>
                )}
                <button type="button" className="button button--small button--danger-text" aria-label={`移除${photoLabel(index)}`} onClick={() => removePhoto(id, index)}>
                  移除
                </button>
              </span>
            )}
          </figure>
        ))}
        {pending.map((item) => (
          <figure key={`pending-${item.key}`} className={`photo-grid__item photo-upload photo-upload--${item.status}`} aria-label={`${item.name}：${statusLabels[item.status]}`}>
            {item.preview ? <img src={item.preview} alt="" /> : <span className="photo-upload__blank" />}
            <span className="photo-upload__status">{statusLabels[item.status]}</span>
            {item.status !== 'uploading' && (
              <span className="photo-grid__actions">
                <button type="button" className="button button--small button--quiet" onClick={() => retry(item.key)}>
                  重試
                </button>
                <button type="button" className="button button--small button--danger-text" aria-label={`移除照片 ${item.name}`} onClick={() => removePending(item)}>
                  移除
                </button>
              </span>
            )}
          </figure>
        ))}
      </div>
      <UndoNotice removal={removal} />
      {!disabled && starting && startTiles(choose)}
      {!disabled && !full && !starting && (
        <div className={camera ? 'photo-sources' : 'stack'}>
          {camera && (
            <label className="button button--secondary photo-sources__camera">
              <TileIcon shape="camera" />
              拍照
              <input className="visually-hidden" type="file" accept="image/*" capture="environment" onChange={handleFiles} />
            </label>
          )}
          <label className="button button--secondary">
            {camera && <TileIcon shape="album" />}
            {addLabel}
            <input className="visually-hidden" type="file" accept="image/*" multiple aria-label={inputLabel} onChange={handleFiles} />
          </label>
        </div>
      )}
      {leftOut > 0 && (
        <p className="hint" role="status">
          最多 {max} 張，有 {leftOut} 張沒有加入
        </p>
      )}
      {busy > 0 && (
        <p className="hint" role="status">
          {online
            ? `照片上傳中（${busy} 張），${saveFirst ? '可以先按儲存' : `完成後才能${waitingAction}`}`
            : allKept
              ? `目前離線，${busy} 張照片已暫存在這台裝置，恢復連線後會自動上傳`
              : `目前離線，${busy} 張照片會在恢復連線後自動上傳，請先不要關閉頁面`}
        </p>
      )}
      {failed > 0 && <ErrorText message={`${failed} 張照片上傳失敗：${pending.find((item) => item.status === 'failed')?.message ?? ''}。請按「重試」或移除後再${waitingAction}`} />}
      {marking !== null && (
        <PhotoMarkup
          src={srcFor(marking)}
          onClose={() => setMarking(null)}
          onSave={async (file) => {
            const photo = await send(file)
            await carry?.(marking, photo.id)
            picks.current.set(photo.id, picks.current.get(marking) ?? 0)
            onChange?.((current) => current.map((id) => (id === marking ? photo.id : id)))
            setMarking(null)
          }}
        />
      )}
    </div>
  )
}

export default PhotoUploader
