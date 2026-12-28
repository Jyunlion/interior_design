import { useId, useState, type ChangeEvent } from 'react'
import type { Selection } from '../../api/types.ts'
import { shrinkPhoto } from '../../lib/photoResize.ts'
import { photosApi } from '../../api/photos.ts'
import { selectionsApi } from '../../api/selections.ts'
import { errorMessage } from '../../api/request.ts'
import { selectionTitle } from '../../lib/selectionDecisions.ts'

type Props = { selection: Selection; onAdded: () => void; className?: string }

function AddSelectionPhoto({ selection, onAdded, className = '' }: Props) {
  const [phase, setPhase] = useState<'ready' | 'sending' | 'failed'>('ready')
  const [files, setFiles] = useState<File[]>([])
  const [error, setError] = useState('')
  const input = useId()
  const name = `${selectionTitle(selection)}（${selection.spec}）`

  async function send(chosen: File[]) {
    setPhase('sending')
    try {
      const added: number[] = []
      for (const file of chosen) {
        added.push((await photosApi.uploadPhoto(selection.caseId, await shrinkPhoto(file))).id)
      }
      await selectionsApi.updateSelection(selection.id, { ...selection, photoIds: [...selection.photoIds, ...added] })
      setPhase('ready')
      onAdded()
    } catch (failure) {
      setError(errorMessage(failure))
      setPhase('failed')
    }
  }

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (chosen.length > 0) {
      setFiles(chosen)
      void send(chosen)
    }
  }

  if (phase === 'sending') {
    return (
      <span className={`add-photo ${className}`} role="status">
        上傳中…
      </span>
    )
  }
  return (
    <span className={`add-photo ${className}`}>
      {phase === 'failed' && (
        <>
          <span className="add-photo__error" role="alert">
            {error}
          </span>
          <button type="button" className="add-photo__button" onClick={() => void send(files)}>
            再傳一次
          </button>
        </>
      )}
      <label className="add-photo__button" htmlFor={input}>
        ＋ 照片
        <input id={input} className="visually-hidden" type="file" accept="image/*" multiple aria-label={`＋ 照片：${name}`} onChange={choose} />
      </label>
    </span>
  )
}

export default AddSelectionPhoto
