import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { inspirationPhotoUrl, inspirationsApi } from '../api/inspirations.ts'
import type { InspirationBatchInput } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import InspirationNoteFields from '../components/InspirationNoteFields.tsx'
import InspirationTagFields from '../components/InspirationTagFields.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PhotoUploader from '../components/PhotoUploader.tsx'
import PictureTiles from '../components/selections/PictureTiles.tsx'
import RestoredDraftNotice from '../components/RestoredDraftNotice.tsx'
import { formatShortDateTime } from '../lib/format.ts'
import { addedText, clearLocalInspirations, emptyInspirationBatch, loadLocalInspirations, maxInspirationBatch, saveLocalInspirations, takeChosenPhotos } from '../lib/inspirationBatch.ts'
import { inspirationsPath } from '../lib/inspirationPlaces.ts'
import '../styles/inspirations.css'
import { errorMessage } from '../api/request.ts'

function InspirationAddPage() {
  const navigate = useNavigate()
  const [restored, setRestored] = useState(() => loadLocalInspirations())
  const [batch, setBatch] = useState<InspirationBatchInput>(() => {
    const { photoIds, room, styles, note, source } = restored ?? emptyInspirationBatch
    return { photoIds, room, styles, note, source }
  })
  const [round, setRound] = useState(0)
  const [pending, setPending] = useState(0)
  const [started, setStarted] = useState(restored !== null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const count = batch.photoIds.length

  useEffect(() => saveLocalInspirations(batch), [batch])

  function countPending(uploads: number) {
    setPending(uploads)
    if (uploads > 0) {
      setStarted(true)
    }
  }

  function set(change: Partial<InspirationBatchInput>) {
    setBatch((current) => ({ ...current, ...change }))
    setError('')
  }

  async function store() {
    if (pending > 0) {
      setError('照片還沒傳完，傳好再存')
      return
    }
    if (count === 0) {
      setError('請先選照片')
      return
    }
    if (count > maxInspirationBatch) {
      setError(`一次最多 ${maxInspirationBatch} 張，請移除 ${count - maxInspirationBatch} 張`)
      return
    }
    setBusy(true)
    try {
      const result = await inspirationsApi.add(batch)
      clearLocalInspirations()
      navigate(inspirationsPath, { replace: true, state: { notice: addedText(result), added: batch.photoIds } })
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void store()
  }

  function startOver() {
    setBatch(emptyInspirationBatch)
    setStarted(false)
    setRestored(null)
    setRound((current) => current + 1)
  }

  return (
    <main className="page page--with-bar">
      <PageHeader title="加照片" backTo={inspirationsPath} />
      {restored && <RestoredDraftNotice text={`已還原 ${formatShortDateTime(restored.savedAt)} 還沒存的照片。`} action="清空重寫" onDiscard={startOver} />}
      <form className="stack" noValidate onSubmit={handleSubmit}>
        <PhotoUploader
          key={round}
          upload={inspirationsApi.uploadPhoto}
          srcFor={inspirationPhotoUrl}
          photoIds={batch.photoIds}
          onChange={(change) => {
            setStarted(true)
            setBatch((current) => ({ ...current, photoIds: change(current.photoIds) }))
          }}
          onPendingChange={countPending}
          startTiles={(onFiles) => <PictureTiles onFiles={onFiles} />}
          camera
          addLabel="從相簿選"
          alt="要加的照片"
          persistKey="inspirations"
          takeChosen={takeChosenPhotos}
          waitingAction="存到圖庫"
        />
        {started && (
          <>
            <InspirationTagFields tags={batch} onChange={set} />
            <InspirationNoteFields notes={batch} onChange={set} />
            <ActionBar notice={<ErrorText message={error} reveal />}>
              <button type="submit" className="button button--primary" disabled={busy || pending > 0}>
                {pending > 0 ? `還有 ${pending} 張在上傳` : count > 0 ? `存 ${count} 張到圖庫` : '存到圖庫'}
              </button>
            </ActionBar>
          </>
        )}
      </form>
    </main>
  )
}

export default InspirationAddPage
