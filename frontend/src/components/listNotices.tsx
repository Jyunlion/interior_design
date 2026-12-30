import type { CaseClientTodo, ListAsk } from '../api/types.ts'
import { editedSinceSent, type SharedListState } from '../lib/clientList.ts'
import { remindedOnText, waitedTooLong } from '../lib/clientReminders.ts'
import { formatNearDateTime } from '../lib/format.ts'
import type { SheetGap } from '../lib/sheetSummaries.ts'
import type { SheetNotice } from '../lib/sheetNotices.ts'
import { ListChanges } from './ClientListStatus.tsx'
import LineShareLink from './LineShareLink.tsx'

const shownAsks = 3

export function askedNotice({ askedBy, askedAt, message }: ListAsk<unknown>, asked: string[]): SheetNotice {
  return {
    id: 'asked',
    kind: 'clientAsked',
    name: '業主請你修改',
    title: `${askedBy} 請你修改，還沒確認`,
    hint: (
      <>
        <p className="muted">{formatNearDateTime(askedAt)}</p>
        {message && <p className="pre-wrap">{message}</p>}
      </>
    ),
    details: asked.length > 0 ? { label: `要改的 ${asked.length} 項`, content: <ListChanges changes={asked} />, open: asked.length <= shownAsks } : undefined,
  }
}

export function changesNotice(list: SharedListState, changes: string[], editedHint = ''): SheetNotice {
  const details = { label: '看改了什麼', content: <ListChanges changes={changes} /> }
  if (editedSinceSent(list)) {
    return { id: 'changes', kind: 'unsent', title: `改了 ${changes.length} 項，還沒傳給業主`, hint: <p>業主的連結還是上次傳的內容。{editedHint}</p>, details }
  }
  const title = `第 ${list.confirmations[0]?.version} 版確認後改了 ${changes.length} 項`
  return list.sentAt ? { id: 'changes', kind: 'changedSinceConfirmed', title: `${title}，等業主再確認`, details, quiet: true } : { id: 'changes', kind: 'unsent', title: `${title}，要再請業主確認`, details }
}

export function reviewNotice(count: number, onGo: () => void, onReviewed: () => void): SheetNotice {
  return {
    id: 'review',
    kind: 'toReview',
    title: `業主補充或寫了備註，${count} 項還沒看過`,
    action: () => (
      <>
        <button type="button" className="button button--secondary button--small" onClick={onGo}>
          去看
        </button>
        <button type="button" className="button button--quiet button--small" onClick={onReviewed}>
          都看過了
        </button>
      </>
    ),
  }
}

export function needsClientReminder(waiting: CaseClientTodo | null): waiting is CaseClientTodo {
  return Boolean(waiting?.token && !waiting.edited && waitedTooLong(waiting.waitingDays))
}

type Reminder = { waiting: CaseClientTodo; name: string; changes: string[]; message: string; sending: boolean; onRemind: () => void }

export function reminderNotice({ waiting, name, changes, message, sending, onRemind }: Reminder): SheetNotice {
  return {
    id: 'remind',
    kind: 'remindClient',
    title: `已等業主 ${waiting.waitingDays} 天，還沒確認${changes.length > 0 ? `改的 ${changes.length} 項` : name}`,
    details: changes.length > 0 ? { label: '看改了什麼', content: <ListChanges changes={changes} /> } : undefined,
    hint: waiting.lastRemindedAt && <p className="muted">{remindedOnText(waiting.lastRemindedAt, waiting.remindCount)}</p>,
    action: (leads) => (
      <LineShareLink className={`button ${leads && !sending ? 'button--line' : 'button--secondary'} button--small`} message={message} onShared={onRemind}>
        LINE 提醒業主
      </LineShareLink>
    ),
  }
}

export function gapNotices(gaps: SheetGap[], onOpen: (id: number, part?: string) => void): SheetNotice[] {
  return gaps.map(({ text, ids: [first], part }) => ({ id: text, kind: 'gap', quiet: true, title: text, act: { onSelect: () => onOpen(first, part) } }))
}
