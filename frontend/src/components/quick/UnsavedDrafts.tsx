import { useSyncExternalStore } from 'react'
import { formatDay } from '../../lib/dateText.ts'
import { draftText, dropQuickDraft, opensInForm, photoCount, quickKinds, sendsByItself, type QuickDraft } from '../../lib/quickDrafts.ts'
import { canSendLater, onQuickSend, sendAgain, sendingDraft } from '../../lib/quickSend.ts'
import { useUnsavedDrafts } from '../../lib/useUnsavedDrafts.ts'
import ProposalDelete from '../ProposalDelete.tsx'

type Props = { today: string; onContinue: (draft: QuickDraft) => void }

function draftDetail(draft: QuickDraft, today: string): string {
  const photos = photoCount(draft)
  return [draft.day === today ? '' : formatDay(draft.day), quickKinds[draft.kind], photos > 0 ? `${photos} 張照片` : '', draftText(draft)].filter(Boolean).join('・')
}

function DraftState({ draft, sending }: { draft: QuickDraft; sending: boolean }) {
  if (draft.refused) {
    return <span className="error-text">{draft.refused}</span>
  }
  if (sending) {
    return <span className="quick-unsaved__state">儲存中…</span>
  }
  if (canSendLater() && sendsByItself(draft)) {
    return <span className="quick-unsaved__state">連上網路就自動存</span>
  }
  return draft.pressed && canSendLater() ? <span className="quick-unsaved__state">{opensInForm(draft.kind) ? '登出過，要打開再存一次' : '登出過，要再存一次'}</span> : null
}

function UnsavedDrafts({ today, onContinue }: Props) {
  const drafts = useUnsavedDrafts()
  const sending = useSyncExternalStore(onQuickSend, sendingDraft)
  if (drafts.length === 0) {
    return null
  }
  return (
    <section className="quick-unsaved" aria-labelledby="quick-unsaved-title">
      <h3 id="quick-unsaved-title" className="quick-unsaved__title">
        還沒存進系統
      </h3>
      <ul className="quick-unsaved__list">
        {drafts.map((draft) => (
          <li key={draft.id} className="quick-unsaved__row">
            <span className="group__main">
              <span className="group__title">{draft.caseName}</span>
              <span className="muted quick-unsaved__detail">{draftDetail(draft, today)}</span>
              <DraftState draft={draft} sending={sending === draft.id} />
            </span>
            {(draft.refused || (!opensInForm(draft.kind) && !sendsByItself(draft))) && (
              <button type="button" className="button button--secondary button--small" aria-label={`${draft.refused ? '再試一次' : '再存一次'}：${draft.caseName} ${quickKinds[draft.kind]}`} onClick={() => sendAgain(draft.id)}>
                {draft.refused ? '再試一次' : '再存一次'}
              </button>
            )}
            {opensInForm(draft.kind) && (
              <button type="button" disabled={sending === draft.id} className="button button--secondary button--small" aria-label={`繼續：${draft.caseName} ${quickKinds[draft.kind]}`} onClick={() => onContinue(draft)}>
                繼續
              </button>
            )}
            <ProposalDelete
              label={`還沒存的${quickKinds[draft.kind]}`}
              action="刪除"
              actionLabel={`刪除還沒存的${quickKinds[draft.kind]}：${draft.caseName}`}
              consequence={photoCount(draft) > 0 ? '照片也會一起刪除。' : ''}
              onDelete={() => dropQuickDraft(draft.id)}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}

export default UnsavedDrafts
