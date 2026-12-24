import { Suspense, useState } from 'react'
import { Link } from 'react-router'
import type { Case } from '../../api/types.ts'
import { beforeSigning } from '../../lib/attention.ts'
import { progressMessage } from '../../lib/clientMessages.ts'
import type { ProgressLink } from '../../lib/useProgressLink.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import { CoverSheet } from './lazyTabs.ts'

type Props = { caseData: Case; progressLink: ProgressLink; onChanged: (caseData: Case) => void }

function CaseProgressLink({ caseData, progressLink, onChanged }: Props) {
  const [choosing, setChoosing] = useState(false)
  return (
    <>
      <ErrorText reveal message={progressLink.error} />
      {progressLink.shown && (
        <ShareActions
          reveal
          token={progressLink.token}
          title="業主進度連結"
          message={progressMessage(caseData, beforeSigning(caseData))}
          onRevoke={() => void progressLink.revoke()}
          onClose={progressLink.hide}
          after={
            <div className="button-row button-row--split">
              <button type="button" className="button button--quiet button--small" onClick={() => setChoosing(true)}>
                換業主看到的照片
              </button>
              <Link className="button button--quiet button--small" to={`/cases/${caseData.id}/weekly`}>
                準備本週進度
              </Link>
            </div>
          }
        />
      )}
      {choosing && (
        <Suspense fallback={null}>
          <CoverSheet
            caseId={caseData.id}
            coverPhotoId={caseData.coverPhotoId}
            start="client"
            onClose={() => setChoosing(false)}
            onSaved={(saved) => {
              setChoosing(false)
              onChanged(saved)
            }}
          />
        </Suspense>
      )}
    </>
  )
}

export default CaseProgressLink
