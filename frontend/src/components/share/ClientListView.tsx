import { type ReactNode, useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../../api/client.ts'
import type { ClientList, ListAsk, ListNoteInput, ShareView } from '../../api/types.ts'
import { changedNotes, groupBySpace, type ListWording, maxClientAdditions, maxListNote, type RefusedList, reviewRefusal } from '../../lib/clientList.ts'
import { spaceChoices } from '../../lib/roomOffers.ts'
import { formatDateTime } from '../../lib/format.ts'
import { loadLocalListReply, saveLocalListReply } from '../../lib/localDrafts.ts'
import { revealHeading } from '../../lib/reveal.ts'
import { useUndoableRemoval } from '../../lib/useUndoableRemoval.ts'
import { ListChanges } from '../ClientListStatus.tsx'
import ErrorText from '../ErrorText.tsx'
import UndoNotice from '../UndoNotice.tsx'
import ClientListReply from './ClientListReply.tsx'
import NextStep from './NextStep.tsx'
import type { UpdateProps } from './updateProps.ts'
import '../../styles/needs.css'

type Reply<A> = { name: string; seen: string; notes: ListNoteInput[]; added: A[] }

export type ClientListDesk<L, A> = ListWording<L> & {
  storage: string
  name: string
  intro: string
  hint: string
  onHold: string
  noteLabel: (line: L) => string
  noteExample: string
  total?: (lines: L[]) => string
  line: (line: L) => ReactNode
  explained?: (lines: L[]) => ReactNode
  version: (lines: L[]) => ReactNode
  addLabel: string
  addMissing: string
  blank: A
  isBlank: (addition: A) => boolean
  tidied: (addition: A) => A
  cleared: (addition: A) => A
  listed: (lines: L[], added: A[], addition: A) => boolean
  additionTitle: (addition: A) => string
  addition: (addition: A) => ReactNode
  fields: (value: A, spaces: string[], onChange: (value: A) => void) => ReactNode
  confirm: (token: string, reply: Reply<A>) => Promise<ShareView>
  askChange: (token: string, reply: Reply<A> & { message: string }) => Promise<ShareView>
  read: (view: ShareView) => ClientList<L> | undefined
}

type ListLine = { id: number; space: string }

type NoteFieldProps<L> = { desk: Pick<ClientListDesk<L, never>, 'title' | 'noteOf' | 'noteLabel' | 'noteExample'>; line: L; note: string | undefined; onChange: (note: string) => void }

function NoteField<L>({ desk, line, note, onChange }: NoteFieldProps<L>) {
  const saved = desk.noteOf(line)
  const [open, setOpen] = useState(false)
  if (!open && note === undefined) {
    return (
      <>
        {saved && <p className="pre-wrap">您的備註：{saved}</p>}
        <button type="button" className="button button--quiet button--small need-note" aria-label={`${saved ? '修改備註' : '寫備註'}：${desk.title(line)}`} onClick={() => setOpen(true)}>
          {saved ? '修改備註' : '＋ 寫備註'}
        </button>
      </>
    )
  }
  return (
    <label className="field">
      <span>備註（{desk.noteLabel(line)}）</span>
      <textarea className="input need-note__input" rows={2} maxLength={maxListNote} value={note ?? saved} placeholder={desk.noteExample} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

function refusedReason({ confirmedBy, askedBy }: RefusedList): string {
  if (confirmedBy) {
    return `${confirmedBy} 剛剛確認過這份清單，所以這次沒有送出`
  }
  return askedBy ? `${askedBy} 剛剛請設計師修改這份清單，所以這次沒有送出` : '設計師剛改過清單，所以還沒送出'
}

function AskedNotice({ ask, onHold }: { ask: ListAsk<unknown>; onHold: string }) {
  return (
    <div className="notice notice--warning stack" role="status">
      <p>
        <strong>已請設計師修改，這份還沒確認</strong>
      </p>
      {ask.message && <p className="pre-wrap">您寫的：{ask.message}</p>}
      <p>{onHold}改好會再傳給您確認。</p>
      <p className="muted">
        {ask.askedBy} 於 {formatDateTime(ask.askedAt)} 送出
      </p>
    </div>
  )
}

function AnsweredAsk({ message, changes }: { message: string; changes: string[] }) {
  return (
    <section className="notice notice--warning need-notice" aria-label="設計師的修改">
      {changes.length > 0 ? (
        <>
          <p className="pre-wrap">您請設計師修改{message && `（${message}）`}之後，設計師改了：</p>
          <ListChanges changes={changes} />
        </>
      ) : (
        <p>設計師看過了，這份內容沒有改。還有疑問，請直接在 LINE 問設計師。</p>
      )}
    </section>
  )
}

function RefusedNotice({ refused }: { refused: RefusedList }) {
  return (
    <div className="notice notice--warning stack" role="alert">
      <p>
        <strong>{refusedReason(refused)}</strong>
      </p>
      {refused.changes.length > 0 && <ListChanges changes={refused.changes} />}
      {refused.lostNotes.length > 0 && <p>沒有送出：{refused.lostNotes.join('、')}，那一項已經拿掉了。</p>}
      <p>您寫的其他內容都還在，請看過新的清單再送出一次。</p>
    </div>
  )
}

function listHeading(name: string, { confirmed, awaiting, ask }: ClientList<unknown>): string {
  if (ask && !ask.answered) {
    return name
  }
  return confirmed && !awaiting ? `${name}（第 ${confirmed.version} 版）` : `請確認${name}`
}

function ClientListView<L extends ListLine, A extends { space: string }>({ token, list, desk, onUpdated }: UpdateProps & { list: ClientList<L>; desk: ClientListDesk<L, A> }) {
  const { lines, awaiting, confirmed, unsent, ask, previous } = list
  const asked = Boolean(ask && !ask.answered)
  const [saved] = useState(() => loadLocalListReply(desk.storage, token, desk.blank))
  const [notes, setNotes] = useState<Record<string, string>>(saved?.notes ?? {})
  const [added, setAdded] = useState<A[]>(saved?.added ?? [])
  const [draft, setDraft] = useState<A>(saved?.draft ?? desk.blank)
  const [message, setMessage] = useState(saved?.message ?? '')
  const [adding, setAdding] = useState(false)
  const [amending, setAmending] = useState(Boolean(saved && withDraft(saved.added, saved.draft).length + Object.keys(saved.notes).length > 0 || saved?.message))
  const [refused, setRefused] = useState<RefusedList | null>(null)
  const [sent, setSent] = useState(false)
  const [addError, setAddError] = useState('')
  const top = useRef<HTMLHeadingElement>(null)

  function withDraft(listed: A[], typing: A): A[] {
    return desk.isBlank(typing) ? listed : [...listed, desk.tidied(typing)]
  }

  const removal = useUndoableRemoval(added, setAdded)
  const editing = !unsent && ((awaiting && !asked) || amending)
  const additions = withDraft(added, draft)
  const noteInputs = changedNotes(lines, notes, desk.noteOf)
  const base = confirmed?.lines ?? previous
  const changes = awaiting && base && !ask ? desk.changes(base, lines) : []

  useEffect(() => {
    saveLocalListReply(desk.storage, token, { notes, added, draft, message }, !message && added.length === 0 && desk.isBlank(draft) && Object.keys(notes).length === 0)
  }, [desk, token, notes, added, draft, message])

  useEffect(() => {
    if (refused || sent) {
      revealHeading(top.current)
    }
  }, [refused, sent])

  function startOver() {
    removal.forget()
    setNotes({})
    setAdded([])
    setDraft(desk.blank)
    setMessage('')
    setAdding(false)
    setAmending(false)
  }

  function add() {
    if (desk.isBlank(draft)) {
      setAddError(desk.addMissing)
      return
    }
    if (desk.listed(lines, added, draft)) {
      setAddError('清單裡已經有這一項')
      return
    }
    setAdded(withDraft(added, draft))
    setDraft(desk.cleared(draft))
    setAdding(false)
  }

  async function send(name: string, call: (reply: Reply<A>) => Promise<ShareView>): Promise<ShareView> {
    try {
      const view = await call({ name, seen: list.seen, notes: noteInputs, added: additions })
      startOver()
      setRefused(null)
      setSent(true)
      return view
    } catch (failure) {
      if (!(failure instanceof ApiError && failure.status === 409)) {
        throw failure
      }
      const view = (await api.getShare(token)) as ShareView
      const latest = desk.read(view)
      if (!latest || latest.seen === list.seen) {
        throw failure
      }
      setSent(false)
      setRefused(reviewRefusal(list, latest, notes, desk))
      setAmending(Boolean(message) || additions.length + noteInputs.length > 0)
      return view
    }
  }

  return (
    <section className="stack">
      <h2 ref={top} tabIndex={-1}>
        {listHeading(desk.name, list)}
      </h2>
      {unsent && <p className="notice notice--warning">預覽：這一版還沒傳給業主，只有您登入時看得到。傳出去以後，業主才會看到並可以確認。</p>}
      {refused && <RefusedNotice refused={refused} />}
      {confirmed && !awaiting && (
        <p className="notice notice--done" role="status">
          {sent && '已送出，設計師會收到通知。'}
          {confirmed.confirmedBy} 於 {formatDateTime(confirmed.confirmedAt)} 確認。
        </p>
      )}
      {ask && asked && !unsent && <AskedNotice ask={ask} onHold={desk.onHold} />}
      {((confirmed && !awaiting) || asked) && <NextStep />}
      {ask?.answered && !refused && <AnsweredAsk message={ask.message} changes={desk.changes(ask.lines, lines)} />}
      {awaiting && !refused && !confirmed && !ask && <p>{desk.intro}</p>}
      {changes.length > 0 && !refused && (
        <div className="notice notice--warning need-notice">
          <p>{confirmed ? `您上次確認（第 ${confirmed.version} 版）之後，設計師改了：` : '您上次看過之後，設計師改了：'}</p>
          <ListChanges changes={changes} />
        </div>
      )}
      {lines.length === 0 && <p className="muted">目前沒有列出項目。</p>}
      {desk.total && lines.length > 0 && <p className="muted">{desk.total(lines)}</p>}
      {desk.explained?.(lines)}
      {groupBySpace(lines).map((group) => (
        <section key={group.space} className="need-group" aria-label={group.space}>
          <h3>{group.space}</h3>
          <ul className="group">
            {group.lines.map((line) => (
              <li key={line.id} className="group__item">
                {desk.line(line)}
                {editing ? (
                  <NoteField desk={desk} line={line} note={notes[line.id]} onChange={(note) => setNotes({ ...notes, [line.id]: note })} />
                ) : (
                  desk.noteOf(line) && <p className="pre-wrap">您的備註：{desk.noteOf(line)}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {editing && added.length > 0 && (
        <section className="need-group" aria-label="您要補充的">
          <h3>您要補充的</h3>
          <ul className="group">
            {added.map((addition) => (
              <li key={desk.additionTitle(addition)} className="group__item">
                <div className="row">
                  {desk.addition(addition)}
                  <button type="button" className="button button--secondary button--small" aria-label={`拿掉：${desk.additionTitle(addition)}`} onClick={() => removal.remove(addition, desk.additionTitle(addition))}>
                    拿掉
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {editing && added.length < maxClientAdditions && <UndoNotice removal={removal} />}
      {editing && !adding && desk.isBlank(draft) && added.length < maxClientAdditions && (
        <button type="button" className="button button--secondary" onClick={() => setAdding(true)}>
          ＋ {desk.addLabel}
        </button>
      )}
      {editing && (adding || !desk.isBlank(draft)) && (
        <section className="card stack" aria-label={desk.addLabel}>
          {desk.fields(draft, spaceChoices(lines.map(({ space }) => space)), (value) => {
            setDraft(value)
            setAddError('')
          })}
          <ErrorText message={addError} />
          <div className="button-row button-row--split">
            <button
              type="button"
              className="button button--quiet"
              onClick={() => {
                setDraft(desk.cleared(draft))
                setAdding(false)
                setAddError('')
              }}
            >
              取消
            </button>
            <button type="button" className="button button--secondary" onClick={add}>
              加進清單
            </button>
          </div>
        </section>
      )}
      {editing && lines.length > 0 && (
        <ClientListReply
          listName={desk.name}
          hint={desk.hint}
          first={awaiting}
          notes={noteInputs.length}
          additions={additions.length}
          message={message}
          onMessage={setMessage}
          onConfirm={(name) => send(name, (reply) => desk.confirm(token, reply))}
          onAskChange={(name, written) => send(name, (reply) => desk.askChange(token, { ...reply, message: written }))}
          onUpdated={onUpdated}
        />
      )}
      {!editing && !unsent && lines.length > 0 && (
        <button type="button" className="button button--secondary no-print" onClick={() => setAmending(true)}>
          {asked ? '想再補充，或改成確認' : '想補充，或有地方要改'}
        </button>
      )}
      {awaiting && confirmed && (
        <details>
          <summary>
            上次確認的第 {confirmed.version} 版（{confirmed.confirmedBy} 於 {formatDateTime(confirmed.confirmedAt)}）
          </summary>
          {desk.version(confirmed.lines)}
        </details>
      )}
    </section>
  )
}

export default ClientListView
