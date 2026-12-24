import { Suspense, useState } from 'react'
import type { Case } from '../../api/types.ts'
import { caseStage, caseStageText } from '../../lib/attention.ts'
import type { ProgressLink } from '../../lib/useProgressLink.ts'
import CaseCover from '../CaseCover.tsx'
import { CallLink, MapLink } from './CaseContact.tsx'
import { CoverSheet } from './lazyTabs.ts'

const coverSize = 76

type Props = { caseData: Case; progressLink: ProgressLink; onChanged: (caseData: Case) => void }

function CaseHead({ caseData, progressLink, onChanged }: Props) {
  const [choosing, setChoosing] = useState(false)
  const { address, clientName, clientPhone, coverPhotoId } = caseData
  const stage = caseStage(caseData)
  return (
    <section className="case-head" aria-label="業主與地點">
      <div className="case-head__top">
        <button type="button" className="case-head__cover" aria-label={coverPhotoId ? '換封面照片' : '選封面照片'} onClick={() => setChoosing(true)}>
          <CaseCover photoId={coverPhotoId} size={coverSize}>
            <span className="case-cover__add">＋ 封面</span>
          </CaseCover>
        </button>
        <div className="case-head__who">
          <p className="case-head__where">
            <span className={`case-card__stage case-card__stage--${stage}`}>{caseStageText(caseData)}</span>{' '}
            {clientName && <strong className="case-head__client">{clientName}</strong>} {address && <span className="muted">{address}</span>}
          </p>
          <div className="case-head__contact">
            <CallLink phone={clientPhone} />
            <MapLink address={address} />
            {!progressLink.shown && (
              <button type="button" className="chip-link" onClick={() => void progressLink.show()}>
                業主進度連結
              </button>
            )}
          </div>
        </div>
      </div>
      {choosing && (
        <Suspense fallback={null}>
          <CoverSheet
            caseId={caseData.id}
            coverPhotoId={coverPhotoId}
            onClose={() => setChoosing(false)}
            onSaved={(saved) => {
              setChoosing(false)
              onChanged(saved)
            }}
          />
        </Suspense>
      )}
    </section>
  )
}

export default CaseHead
