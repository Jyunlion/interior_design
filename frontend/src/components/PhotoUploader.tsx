import { useEffect, useEffectEvent, useRef, useState, type ChangeEvent } from 'react'
import { api, errorMessage, isRetryableError, photoUrl, thumbUrl } from '../api/client.ts'
import ErrorText from './ErrorText.tsx'
import PhotoMarkup from './PhotoMarkup.tsx'
import { shrinkPhoto } from '../lib/photoResize.ts'
import { uploadRetryDelays, useOnline, waitForRetry } from '../lib/network.ts'
import { deletePendingPhoto, loadPendingPhotos, savePendingPhoto } from '../lib/pendingPhotos.ts'

type Props = {
  caseId?: number
  upload?: (file: File) => Promise<{ id: number }>
  srcFor?: (id: number) => string
  photoIds?: number[]
  onChange?: (photoIds: number[]) => void
  onUploaded?: (photoId: number) => void
  onPendingChange?: (pending: number) => void
  disabled?: boolean
  full?: boolean
  addLabel?: string
  alt?: string
  markup?: boolean
  persistKey?: string
  waitingAction?: string
}

const noPhotos: number[] = []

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
  full = false,
  addLabel = '加入照片',
  alt = '已上傳照片',
  markup = upload === undefined,
  persistKey,
  waitingAction = '儲存',
}: Props) {
  const send = upload ?? ((file: File) => api.uploadPhoto(caseId ?? 0, file))
  const [pending, setPending] = useState<PendingUpload[]>([])
  const [marking, setMarking] = useState<number | null>(null)
  const online = useOnline()
  const files = useRef(new Map<number, File>())
  const nextKey = useRef(1)
  const idsRef = useRef(photoIds)
  const lifetime = useRef(new AbortController())
  const wakers = useRef(new Map<number, () => void>())
  const keptIds = useRef(new Map<number, Promise<number | null>>())
  const previews = useRef(new Map<number, string>())

  useEffect(() => {
    idsRef.current = photoIds
  }, [photoIds])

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
    const added = photos.map((photo) => track(photo.name, photo.file, Promise.resolve(photo.id)))
    setPending((current) => [...added, ...current])
    added.forEach((item) => void attempt(item.key))
  })

  useEffect(() => {
    if (!persistKey) {
      return
    }
    let active = true
    void loadPendingPhotos(persistKey).then((photos) => {
      if (active && photos.length > 0) {
        restore(photos)
      }
    })
    return () => {
      active = false
    }
  }, [persistKey])

  useEffect(() => {
    onPendingChange?.(pending.length)
  }, [pending.length, onPendingChange])

  function update(key: number, change: Partial<PendingUpload>) {
    setPending((current) => current.map((item) => (item.key === key ? { ...item, ...change } : item)))
  }

  function track(name: string, file: File, kept: Promise<number | null> | null): PendingUpload {
    const key = nextKey.current++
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

  async function attempt(key: number) {
    const signal = lifetime.current.signal
    for (let tries = 0; ; tries++) {
      const file = files.current.get(key)
      if (!file || signal.aborted) {
        return
      }
      update(key, { status: 'uploading', message: '' })
      try {
        const photo = await send(file)
        if (signal.aborted) {
          return
        }
        const next = [...idsRef.current, photo.id]
        idsRef.current = next
        onUploaded?.(photo.id)
        onChange?.(next)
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

  async function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? [])
    event.target.value = ''
    const added = await Promise.all(
      chosen.map(async (original) => {
        const file = await shrinkPhoto(original)
        const kept = persistKey ? savePendingPhoto(persistKey, original.name, file) : null
        return { item: track(original.name, file, kept), kept }
      }),
    )
    if (added.length === 0) {
      return
    }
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

  const failed = pending.filter((item) => item.status === 'failed').length
  const busy = pending.length - failed
  const allKept = pending.every((item) => item.kept)

  return (
    <div className="stack">
      <div className="photo-grid">
        {photoIds.map((id) => (
          <figure key={id} className="photo-grid__item">
            <img src={thumbUrl(srcFor(id))} alt={alt} loading="lazy" />
            {!disabled && (
              <span className="photo-grid__actions">
                {markup && (
                  <button type="button" className="button button--small button--quiet" onClick={() => setMarking(id)}>
                    標註
                  </button>
                )}
                <button type="button" className="button button--small button--danger-text" onClick={() => onChange?.(photoIds.filter((p) => p !== id))}>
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
                <button type="button" className="button button--small button--danger-text" onClick={() => finish(item.key)}>
                  移除
                </button>
              </span>
            )}
          </figure>
        ))}
      </div>
      {!disabled && !full && (
        <label className="button button--secondary">
          {addLabel}
          <input className="visually-hidden" type="file" accept="image/*" multiple onChange={handleFiles} />
        </label>
      )}
      {busy > 0 && (
        <p className="hint" role="status">
          {online
            ? `照片上傳中（${busy} 張），完成後才能${waitingAction}`
            : allKept
              ? `目前離線，${busy} 張照片已暫存在這支手機，恢復連線後會自動上傳`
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
            onChange?.(photoIds.map((id) => (id === marking ? photo.id : id)))
            setMarking(null)
          }}
        />
      )}
    </div>
  )
}

export default PhotoUploader
