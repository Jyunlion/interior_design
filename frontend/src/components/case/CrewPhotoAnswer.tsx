import { useState } from 'react'
import type { CrewAssignment, MissingPhotoItem } from '../../api/types.ts'
import { answeredPhotoItems } from '../../lib/photoLists.ts'
import ErrorText from '../ErrorText.tsx'
import RetakePhotosShare from '../RetakePhotosShare.tsx'
import { useMissingPhotos } from '../useMissingPhotos.ts'

type Props = { assignment: CrewAssignment; onChanged: () => void }

function CrewPhotoAnswer({ assignment, onChanged }: Props) {
  const answered = answeredPhotoItems(assignment.photoItems ?? [])
  const [asked, setAsked] = useState<MissingPhotoItem[]>([])
  const { token, busy, error, askCrew, waiveAll, close } = useMissingPhotos(assignment.id, answered)

  if (token) {
    return (
      <div className="notice stack">
        <RetakePhotosShare crew={assignment} items={asked} token={token} />
        <button type="button" className="button button--quiet button--small" onClick={close}>
          關閉
        </button>
      </div>
    )
  }
  if (answered.length === 0) {
    return null
  }
  function ask() {
    setAsked(answered)
    void askCrew(onChanged)
  }
  return (
    <section className="notice notice--warning stack" aria-label="師傅沒拍的原因">
      <p className="pre-wrap">
        <strong>師傅說「{answered[0].answer}」，等你確認：</strong>
        {answered.map((item) => item.name).join('、')}
      </p>
      <p className="hint">你還沒決定前，要蓋上去的工種會繼續看到「先別蓋上去」。</p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" disabled={busy} onClick={ask}>
          請師傅補拍
        </button>
        <button type="button" className="button button--primary button--small" disabled={busy} onClick={() => void waiveAll(onChanged)}>
          同意，不用拍了
        </button>
      </div>
      <ErrorText message={error} />
    </section>
  )
}

export default CrewPhotoAnswer
