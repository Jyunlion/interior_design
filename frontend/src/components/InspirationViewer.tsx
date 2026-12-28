import { useRef, useState, type TouchEvent } from 'react'
import { Link } from 'react-router'
import { inspirationPhotoUrl, inspirationsApi } from '../api/inspirations.ts'
import type { Inspiration, InspirationInput } from '../api/types.ts'
import { styleLabels, roomLabel, usageText } from '../lib/inspirations.ts'
import { leaveQuietly } from '../lib/leaving.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { useDialogKeys } from '../lib/useDialogKeys.ts'
import DeleteConfirm from './DeleteConfirm.tsx'
import ErrorText from './ErrorText.tsx'
import InspirationNoteFields from './InspirationNoteFields.tsx'
import InspirationTagFields from './InspirationTagFields.tsx'
import { errorMessage } from '../api/request.ts'

const swipeDistance = 48

function toInput({ room, styles, note, source, favourite }: Inspiration): InspirationInput {
  return { room, styles, note, source, favourite }
}

function EditForm({ photo, onSave, onCancel }: { photo: Inspiration; onSave: (input: InspirationInput) => Promise<boolean>; onCancel: () => void }) {
  const [input, setInput] = useState(() => toInput(photo))
  const [busy, setBusy] = useState(false)

  async function store(): Promise<boolean> {
    setBusy(true)
    const saved = await onSave(input)
    setBusy(false)
    return saved
  }

  const { form, submit } = useKeepTyping({ value: input, what: '照片的標籤', save: store })

  return (
    <form ref={form} className="stack" aria-label="編輯標籤" onSubmit={submit}>
      <InspirationTagFields tags={input} onChange={(tags) => setInput((current) => ({ ...current, ...tags }))} />
      <InspirationNoteFields notes={input} onChange={(notes) => setInput((current) => ({ ...current, ...notes }))} />
      <div className="button-row button-row--split inspiration-viewer__save">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          儲存
        </button>
      </div>
    </form>
  )
}

type Props = {
  photo: Inspiration
  previous?: Inspiration
  next?: Inspiration
  onShow: (photo: Inspiration) => void
  onChanged: (photo: Inspiration) => void
  onDeleted: (photo: Inspiration) => void
  onClose: () => void
  beside?: boolean
  onEnlarge?: () => void
}

function InspirationViewer({ photo, previous, next, onShow, onChanged, onDeleted, onClose, beside = false, onEnlarge }: Props) {
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const show = (other: Inspiration | undefined) => other && onShow(other)
  const closeButton = useDialogKeys<HTMLButtonElement>({ Escape: onClose, ArrowLeft: () => show(previous), ArrowRight: () => show(next) }, !beside)
  const tags = [roomLabel(photo.room), ...styleLabels(photo.styles)].filter(Boolean)
  const usage = usageText(photo)

  async function save(input: InspirationInput): Promise<boolean> {
    setBusy(true)
    try {
      onChanged(await inspirationsApi.update(photo.id, input))
      setMode('view')
      setError('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  function endSwipe(event: TouchEvent) {
    const start = touch.current
    const end = event.changedTouches[0]
    touch.current = null
    if (start && end && Math.abs(end.clientX - start.x) > swipeDistance && Math.abs(end.clientX - start.x) > 2 * Math.abs(end.clientY - start.y)) {
      show(end.clientX > start.x ? previous : next)
    }
  }

  return (
    <div className={beside ? 'photo-beside' : 'inspiration-viewer'} role={beside ? 'region' : 'dialog'} aria-modal={beside ? undefined : true} aria-label="靈感照片">
      <div
        className="inspiration-viewer__stage"
        onTouchStart={(event) => {
          const { clientX: x, clientY: y } = event.touches[0]
          touch.current = event.touches.length === 1 ? { x, y } : null
        }}
        onTouchEnd={endSwipe}
      >
        <img key={photo.id} src={inspirationPhotoUrl(photo.id)} alt={tags.join('、') || '沒標籤的照片'} />
        <button ref={closeButton} type="button" className="inspiration-viewer__close" onClick={onClose}>
          關閉
        </button>
        {beside && (
          <button type="button" className="inspiration-viewer__close photo-beside__enlarge" onClick={onEnlarge}>
            放大
          </button>
        )}
        {previous && (
          <button type="button" className="inspiration-viewer__turn inspiration-viewer__turn--previous" aria-label="上一張" onClick={() => show(previous)}>
            ‹
          </button>
        )}
        {next && (
          <button type="button" className="inspiration-viewer__turn inspiration-viewer__turn--next" aria-label="下一張" onClick={() => show(next)}>
            ›
          </button>
        )}
      </div>
      <div className="inspiration-viewer__panel stack" data-tab-content>
        <ErrorText message={error} />
        {mode === 'edit' ? (
          <EditForm photo={photo} onSave={save} onCancel={() => setMode('view')} />
        ) : (
          <>
            {tags.length > 0 ? (
              <ul className="inspiration-viewer__tags" aria-label="標籤">
                {tags.map((tag) => (
                  <li key={tag}>{tag}</li>
                ))}
              </ul>
            ) : (
              <p className="muted">還沒有標籤</p>
            )}
            {photo.note && <p className="pre-wrap">{photo.note}</p>}
            {(photo.source || photo.sourceCaseName) && (
              <p className="muted">
                {photo.source && <>出處：{photo.source}　</>}
                {photo.sourceCaseName && <Link to={`/cases/${photo.sourceCaseId}`}>{photo.sourceCaseName}</Link>}
              </p>
            )}
            {photo.withoutConsent && <p className="text-warning">這案的業主沒有同意公開照片</p>}
            {usage && <p className="muted">{usage}</p>}
            {mode === 'delete' ? (
              <DeleteConfirm
                label="這張照片"
                consequence="已放進提案的照片會留著。"
                onDelete={async () => {
                  await inspirationsApi.remove(photo.id)
                  leaveQuietly(() => onDeleted(photo))
                }}
                onCancel={() => setMode('view')}
              />
            ) : (
              <div className="inspiration-viewer__actions">
                <button type="button" className="button button--danger-text" onClick={() => setMode('delete')}>
                  刪除
                </button>
                <button type="button" className="button button--secondary inspiration-viewer__favourite" aria-pressed={photo.favourite} disabled={busy} onClick={() => void save({ ...toInput(photo), favourite: !photo.favourite })}>
                  <span aria-hidden="true">{photo.favourite ? '★' : '☆'}</span> 最愛
                </button>
                <button type="button" className="button button--secondary" onClick={() => setMode('edit')}>
                  編輯標籤
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default InspirationViewer
