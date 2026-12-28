import { useEffect, useRef, useState } from 'react'
import { revealPanel } from '../../lib/reveal.ts'
import { type CandidateDraft, readPrice } from '../../lib/showroom.ts'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import type { HeldShot } from '../../lib/useHeldShot.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import ErrorText from '../ErrorText.tsx'
import CameraButton from './CameraButton.tsx'
import TagFields from './TagFields.tsx'

type Props = {
  title: string
  value: CandidateDraft
  shot: HeldShot
  tags: File[]
  stops: string[]
  busy: boolean
  error: string
  onChange: (change: Partial<CandidateDraft>) => void
  onTag: (photo: File) => Promise<boolean>
  onSave: (chosen: boolean, next?: File) => Promise<boolean>
  onDrop: () => void
}

const unreadable = '看不懂這個價格，只填數字就好，例如 320'

function TagPhoto({ file, index }: { file: File; index: number }) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(file)
    image.current?.setAttribute('src', url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <img ref={image} alt={`標籤 ${index + 1}`} />
}

function ShotForm({ title, value, shot, tags, stops, busy, error, onChange, onTag, onSave, onDrop }: Props) {
  const [tagError, setTagError] = useState('')
  const field = useFieldError<'price'>()
  const card = useRef<HTMLElement>(null)

  useEffect(() => revealPanel(card.current), [])

  function readable(): boolean {
    if (readPrice(value.price) === null) {
      field.fail('price', unreadable)
      return false
    }
    return true
  }

  const save = async (chosen: boolean, next?: File) => readable() && !busy && (await onSave(chosen, next))
  useUnsavedEdit({ dirty: shot.onlyHere, what: `${title}的照片`, save: () => save(false), element: card })

  async function addTag(photo: File) {
    setTagError((await onTag(photo)) ? '' : '標籤的照片沒有留住，請再拍一次')
  }

  return (
    <section ref={card} className="showroom-shot" aria-label={`剛拍的${title}`}>
      <div className="showroom-shot__photos">
        <img src={shot.url} alt={`剛拍的${title}`} />
        {tags.map((file, index) => (
          <TagPhoto key={index} file={file} index={index} />
        ))}
        <CameraButton label="拍標籤" name={title} className="button--secondary" onPhoto={(photo) => void addTag(photo)} />
      </div>
      <ErrorText message={tagError} />
      <TagFields value={value} stops={stops} field={field} onChange={onChange} />
      {shot.onlyHere && <p className="notice notice--warning">照片還沒留在這支手機，存好之前先不要離開這一頁。</p>}
      <ErrorText message={error} reveal />
      <CameraButton label="存好，再拍一款" name={title} className="button--primary button--block" ready={readable} onPhoto={(photo) => void save(false, photo)} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={() => void save(false)}>
          存好
        </button>
        <button type="button" className="button button--secondary" disabled={busy} aria-label={`就這個，業主當面選定：${title}`} onClick={() => void save(true)}>
          就這個
        </button>
      </div>
      <button type="button" className="button button--quiet button--small showroom-shot__drop" disabled={busy} onClick={onDrop}>
        不要這張
      </button>
    </section>
  )
}

export default ShotForm
