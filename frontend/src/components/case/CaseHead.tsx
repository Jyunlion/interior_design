import { Suspense, useState } from 'react'
import type { Case } from '../../api/types.ts'
import { caseStage } from '../../lib/attention.ts'
import { progressMessage } from '../../lib/clientMessages.ts'
import type { ProgressLink } from '../../lib/useProgressLink.ts'
import CaseCover from '../CaseCover.tsx'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import { CoverSheet } from './lazyTabs.ts'

const coverSize = 76

function mapUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
}

type Props = { caseData: Case; progressLink: ProgressLink; onChanged: (caseData: Case) => void }

function CaseHead({ caseData, progressLink, onChanged }: Props) {
  const [choosing, setChoosing] = useState(false)
  const { address, clientName, clientPhone, coverPhotoId } = caseData
  return (
    <section className="case-head" aria-label="業主與地點">
      <div className="case-head__top">
        <button type="button" className="case-head__cover" aria-label={coverPhotoId ? '換封面照片' : '選封面照片'} onClick={() => setChoosing(true)}>
          <CaseCover photoId={coverPhotoId} size={coverSize}>
            <span className="case-cover__add">＋ 封面</span>
          </CaseCover>
        </button>
        <div className="case-head__who">
          {(clientName || address) && (
            <p className="case-head__where">
              {clientName && <strong className="case-head__client">{clientName}</strong>} {address && <span className="muted">{address}</span>}
            </p>
          )}
          <div className="case-head__contact">
            {clientPhone && (
              <a className="chip-link" href={`tel:${clientPhone.replace(/[^\d+]/g, '')}`}>
                電話
              </a>
            )}
            {address && (
              <a className="chip-link" href={mapUrl(address)} target="_blank" rel="noreferrer">
                地圖
              </a>
            )}
            {!progressLink.shown && (
              <button type="button" className="chip-link" onClick={() => void progressLink.show()}>
                業主進度連結
              </button>
            )}
          </div>
        </div>
      </div>
      <ErrorText reveal message={progressLink.error} />
      {progressLink.shown && (
        <ShareActions
          reveal
          token={progressLink.token}
          title="業主進度連結"
          message={progressMessage(caseData, caseStage(caseData) === 'quoting')}
          onRevoke={() => void progressLink.revoke()}
          onClose={progressLink.hide}
        />
      )}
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
