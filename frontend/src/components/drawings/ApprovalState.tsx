import type { CaseDocument } from '../../api/types.ts'
import { confirmedLabel, lastConfirmed } from '../../lib/documents.ts'
import { openedLabel } from '../../lib/linkOpens.ts'
import type { DrawingApprovalFlow } from '../../lib/useDrawingApproval.ts'
import ClientWaitReminder from '../ClientWaitReminder.tsx'
import { remindedOnText } from '../../lib/clientReminders.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import SignatureImage from '../SignatureImage.tsx'
import { signatureUrl } from '../../api/fileUrls.ts'
import type { FindOpen } from '../../lib/useLinkOpens.ts'

type Props = {
  latest: CaseDocument
  older: CaseDocument[]
  approval: DrawingApprovalFlow
  findOpen: FindOpen
  inBar?: boolean
  resending: boolean
  onResent: () => void
}

function ApprovalState({ latest, older, approval, findOpen, inBar = false, resending, onResent }: Props) {
  const { stage, token, message } = approval
  if (stage === 'signed' && latest.approval) {
    const { confirmedBy, signed } = latest.approval
    return (
      <details className="document-approval">
        <summary>
          <span className="drawing-state drawing-state--done">{confirmedLabel(latest, latest.approval)}</span> <span className="muted">{confirmedBy} 簽名</span>
        </summary>
        {signed && <SignatureImage src={signatureUrl('drawing', latest.id)} name={confirmedBy} />}
      </details>
    )
  }
  const previous = lastConfirmed(older)
  if (stage === 'none') {
    return (
      <div className="document-approval stack">
        <ErrorText message={approval.error} />
        <div className="wait-line">
          <p className="muted">
            尚未請業主確認
            {previous?.approval && `（${confirmedLabel(previous, previous.approval)}）`}
          </p>
          {!inBar && (
            <button type="button" className="button button--secondary button--small" onClick={() => void approval.request()}>
              請業主確認這一版
            </button>
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="document-approval stack">
      <ErrorText message={approval.error} />
      <p>
        <span className="drawing-state drawing-state--todo">{stage === 'unsent' ? '還沒傳給業主' : '等業主簽名'}</span>{' '}
        {stage !== 'unsent' && <span className="muted">{openedLabel(findOpen('drawing_approval', latest.id))}</span>}
      </p>
      {(stage === 'unsent' || resending) && (
        <ShareActions
          reveal={approval.justAsked || resending}
          token={token}
          title="簽名確認連結：傳給業主簽名確認這一版"
          lineLabel="LINE 傳確認連結"
          lineTone={inBar && stage === 'unsent' ? 'elsewhere' : 'primary'}
          message={message}
          onShared={() => {
            onResent()
            void approval.recordSent()
          }}
          onClose={resending ? onResent : undefined}
        />
      )}
      {stage === 'late' && !resending && inBar && (
        <p className="text-warning">
          傳出 {approval.waitingDays} 天還沒簽名
          {latest.approval?.lastRemindedAt && <span className="muted">・{remindedOnText(latest.approval.lastRemindedAt, latest.approval.remindCount)}</span>}
        </p>
      )}
      {stage === 'late' && !resending && !inBar && (
        <ClientWaitReminder
          inRow
          leads={false}
          label="圖面確認提醒"
          waiting={`傳出 ${approval.waitingDays} 天還沒簽名`}
          message={approval.reminder}
          lastRemindedAt={latest.approval?.lastRemindedAt}
          remindCount={latest.approval?.remindCount}
          onRemind={() => void approval.recordReminder()}
        />
      )}
    </div>
  )
}

export default ApprovalState
