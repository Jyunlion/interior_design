import { useState } from 'react'
import { inspirationsApi } from '../api/inspirations.ts'
import type { InspirationLibrary } from '../api/types.ts'
import { useDialogKeys } from '../lib/useDialogKeys.ts'
import ErrorText from './ErrorText.tsx'
import InspirationTagFields from './InspirationTagFields.tsx'
import { errorMessage } from '../api/request.ts'

type Props = {
  ids: number[]
  onTagged: (library: InspirationLibrary) => void
  onClose: () => void
}

function InspirationTagSheet({ ids, onTagged, onClose }: Props) {
  const [tags, setTags] = useState({ room: '', styles: [] as string[] })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const closeButton = useDialogKeys<HTMLButtonElement>({ Escape: onClose })

  async function save() {
    if (!tags.room && tags.styles.length === 0) {
      setError('請先選空間或風格')
      return
    }
    setBusy(true)
    try {
      onTagged(await inspirationsApi.tag({ ids, ...tags }))
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉加標籤" onClick={onClose} />
      <div className="sheet sheet--short" role="dialog" aria-modal="true" aria-label="加標籤">
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">{ids.length} 張照片加標籤</h2>
          <button ref={closeButton} type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        <InspirationTagFields tags={tags} onChange={setTags} />
        <ErrorText message={error} />
        <button type="button" className="button button--primary button--block" disabled={busy} onClick={() => void save()}>
          儲存標籤
        </button>
      </div>
    </>
  )
}

export default InspirationTagSheet
