import { useEffect, useRef, useState } from 'react'
import type { Case } from '../../api/types.ts'
import { useGuardedClose } from '../../lib/unsavedEdits.ts'
import ClientPhotoPicker from './ClientPhotoPicker.tsx'
import OwnCover from './OwnCover.tsx'

export type CoverViewer = 'client' | 'me'

const viewers: { viewer: CoverViewer; label: string }[] = [
  { viewer: 'client', label: '業主看到的' },
  { viewer: 'me', label: '只有我看到的' },
]

type Props = { caseId: number; coverPhotoId?: number; start?: CoverViewer; onClose: () => void; onSaved: (caseData: Case) => void }

function CoverSheet({ caseId, coverPhotoId, start = 'me', onClose, onSaved }: Props) {
  const [viewer, setViewer] = useState(start)
  const close = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLElement>(null)
  const leave = useGuardedClose(sheet, onClose)
  const switchTo = useGuardedClose(sheet, setViewer)

  useEffect(() => close.current?.focus(), [])

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉封面照片" onClick={leave} />
      <section ref={sheet} className="sheet" role="dialog" aria-modal="true" aria-label="封面照片" onKeyDown={(event) => event.key === 'Escape' && leave()}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">封面照片</h2>
          <button ref={close} type="button" className="button button--secondary" onClick={leave}>
            關閉
          </button>
        </div>
        <div className="segmented" role="group" aria-label="給誰看">
          {viewers.map((option) => (
            <button key={option.viewer} type="button" aria-pressed={viewer === option.viewer} className={`segmented__option${viewer === option.viewer ? ' segmented__option--active' : ''}`} onClick={() => switchTo(option.viewer)}>
              {option.label}
            </button>
          ))}
        </div>
        {viewer === 'client' ? <ClientPhotoPicker caseId={caseId} /> : <OwnCover caseId={caseId} coverPhotoId={coverPhotoId} onSaved={onSaved} />}
      </section>
    </>
  )
}

export default CoverSheet
