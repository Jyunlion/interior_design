import type { Case } from '../../api/types.ts'
import { beforeSigning } from '../../lib/attention.ts'
import { progressMessage } from '../../lib/clientMessages.ts'
import type { ProgressLink } from '../../lib/useProgressLink.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'

function CaseProgressLink({ caseData, progressLink }: { caseData: Case; progressLink: ProgressLink }) {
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
        />
      )}
    </>
  )
}

export default CaseProgressLink
