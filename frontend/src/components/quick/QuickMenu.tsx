import { useSyncExternalStore, type ChangeEvent } from 'react'
import { Link } from 'react-router'
import { useUnsavedDrafts } from '../../lib/useUnsavedDrafts.ts'
import { draftText, dropQuickDraft, opensInForm, photoCount, quickKinds, sendsByItself, type QuickDraft, type QuickKind } from '../../lib/quickDrafts.ts'
import { canSendLater, onQuickSend, sendAgain, sendingDraft } from '../../lib/quickSend.ts'
import { wrapUpPath } from '../../lib/wrapUpPath.ts'
import ProposalDelete from '../ProposalDelete.tsx'
import SpotReminder from '../spots/SpotReminder.tsx'
import QuickIcon, { type QuickShape } from './QuickIcon.tsx'
import { formatDay } from '../../lib/dateText.ts'

type Props = {
  chosen: { id: number; name: string } | undefined
  today: string
  onStart: (kind: QuickKind, files?: File[]) => void
  onMeasure: (photo: File) => void
  onContinue: (draft: QuickDraft) => void
}

const smallTiles: { kind: QuickKind; label: string; shape: QuickShape }[] = [
  { kind: 'expense', label: '記支出', shape: 'expense' },
  { kind: 'todo', label: '加待辦', shape: 'todo' },
  { kind: 'punch', label: '記缺失', shape: 'punch' },
]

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

function UnsavedDrafts({ today, onContinue }: Pick<Props, 'today' | 'onContinue'>) {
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

function QuickMenu({ chosen, today, onStart, onMeasure, onContinue }: Props) {
  const waiting = chosen === undefined

  function handlePhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    if (files.length > 0) {
      onStart('log', files)
    }
  }

  function handleMeasure(event: ChangeEvent<HTMLInputElement>) {
    const [photo] = event.target.files ?? []
    if (photo) {
      onMeasure(photo)
    }
    event.target.value = ''
  }

  return (
    <>
      <UnsavedDrafts today={today} onContinue={onContinue} />
      <div className="quick-tiles">
        <label className={`quick-tile quick-tile--main${waiting ? ' is-disabled' : ''}`}>
          <QuickIcon shape="camera" />
          拍照記日誌
          <input className="visually-hidden" type="file" accept="image/*" capture="environment" multiple disabled={waiting} onChange={handlePhotos} />
        </label>
        <button type="button" className="quick-tile" disabled={waiting} onClick={() => onStart('log')}>
          <QuickIcon shape="log" />
          寫日誌
        </button>
        <label className={`quick-tile${waiting ? ' is-disabled' : ''}`}>
          <QuickIcon shape="measure" />
          拍照標尺寸
          <input className="visually-hidden" type="file" accept="image/*" capture="environment" disabled={waiting} onChange={handleMeasure} />
        </label>
        {smallTiles.map(({ kind, label, shape }) => (
          <button key={kind} type="button" className="quick-tile" disabled={waiting} onClick={() => onStart(kind)}>
            <QuickIcon shape={shape} />
            {label}
          </button>
        ))}
        {!waiting && (
          <Link className="quick-tile" to={`/cases/${chosen.id}/change-orders/new`} replace>
            <QuickIcon shape="change" />
            開變更單
          </Link>
        )}
      </div>
      {chosen && <SpotReminder key={chosen.id} of={{ id: chosen.id, name: chosen.name, archivedAt: null }} today={today} />}
      <div className="button-row button-row--split">
        <Link className="button button--quiet" to="/cases/new" replace>
          ＋ 新增案件
        </Link>
        <Link className="button button--quiet" to={wrapUpPath} replace>
          今天收尾
        </Link>
      </div>
    </>
  )
}

export default QuickMenu
