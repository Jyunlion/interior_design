import { useEffect, useRef, useState } from 'react'
import { api, ApiError, needsApi } from '../../api/client.ts'
import type { ClientNeeds, NeedAdditionInput, NeedLine, ShareView } from '../../api/types.ts'
import { formatDateTime } from '../../lib/format.ts'
import { loadLocalNeedReply, saveLocalNeedReply } from '../../lib/localDrafts.ts'
import { allAdditions, changedNotes, confirmLabel, reviewRefusal, type RefusedNeeds } from '../../lib/needReply.ts'
import { alreadyListed, groupBySpace, maxClientAdditions, maxNeedText, needChanges, needTitle, spaceChoices, wholeHome } from '../../lib/needs.ts'
import { revealHeading } from '../../lib/reveal.ts'
import ErrorText from '../ErrorText.tsx'
import NeedFields from '../NeedFields.tsx'
import NeedPriorityBadge from '../NeedPriorityBadge.tsx'
import NeedVersion from '../NeedVersion.tsx'
import ConfirmForm from './ConfirmForm.tsx'
import type { UpdateProps } from './updateProps.ts'
import '../../styles/needs.css'

const blankAddition: NeedAdditionInput = { space: wholeHome, text: '', priority: 'want' }

function NoteField({ line, note, onChange }: { line: NeedLine; note: string | undefined; onChange: (note: string) => void }) {
  const [open, setOpen] = useState(false)
  if (!open && note === undefined) {
    return (
      <>
        {line.note && <p className="pre-wrap">您的備註：{line.note}</p>}
        <button type="button" className="button button--quiet button--small need-note" aria-label={`${line.note ? '修改備註' : '寫備註'}：${needTitle(line)}`} onClick={() => setOpen(true)}>
          {line.note ? '修改備註' : '＋ 寫備註'}
        </button>
      </>
    )
  }
  return (
    <label className="field">
      <span>備註（{line.text}）</span>
      <textarea className="input need-note__input" rows={2} maxLength={maxNeedText} value={note ?? line.note} placeholder="例：要放得下吸塵器和行李箱" onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

function ChangeList({ changes }: { changes: string[] }) {
  return (
    <ul className="need-changes">
      {changes.map((change) => (
        <li key={change}>{change}</li>
      ))}
    </ul>
  )
}

function RefusedNotice({ refused }: { refused: RefusedNeeds }) {
  return (
    <div className="notice notice--warning stack" role="alert">
      <p>
        <strong>{refused.confirmedBy ? `${refused.confirmedBy} 剛剛確認過這份清單，所以這次沒有送出` : '設計師剛改過清單，所以還沒送出'}</strong>
      </p>
      {refused.changes.length > 0 && <ChangeList changes={refused.changes} />}
      {refused.lostNotes.length > 0 && <p>沒有送出：{refused.lostNotes.join('、')}，那一項已經拿掉了。</p>}
      <p>您寫的其他內容都還在，請看過新的清單再送出一次。</p>
    </div>
  )
}

function NeedsView({ token, needs, onUpdated }: UpdateProps & { needs: ClientNeeds }) {
  const { lines, awaiting, confirmed } = needs
  const [saved] = useState(() => loadLocalNeedReply(token))
  const [notes, setNotes] = useState<Record<string, string>>(saved?.notes ?? {})
  const [added, setAdded] = useState<NeedAdditionInput[]>(saved?.added ?? [])
  const [draft, setDraft] = useState<NeedAdditionInput>(saved?.draft ?? blankAddition)
  const [adding, setAdding] = useState(false)
  const [amending, setAmending] = useState(Boolean(saved && allAdditions(saved).length + Object.keys(saved.notes).length > 0))
  const [refused, setRefused] = useState<RefusedNeeds | null>(null)
  const [sent, setSent] = useState(false)
  const [addError, setAddError] = useState('')
  const top = useRef<HTMLHeadingElement>(null)

  const editing = awaiting || amending
  const additions = allAdditions({ added, draft })
  const noteInputs = changedNotes(lines, notes)
  const changes = awaiting && confirmed ? needChanges(confirmed.lines, lines) : []

  useEffect(() => {
    saveLocalNeedReply(token, { notes, added, draft })
  }, [token, notes, added, draft])

  useEffect(() => {
    if (refused || sent) {
      revealHeading(top.current)
    }
  }, [refused, sent])

  function startOver() {
    setNotes({})
    setAdded([])
    setDraft(blankAddition)
    setAdding(false)
    setAmending(false)
  }

  function add() {
    if (!draft.text.trim()) {
      setAddError('請先寫需求')
      return
    }
    if (alreadyListed([...lines, ...added], draft)) {
      setAddError('清單裡已經有這一項')
      return
    }
    setAdded([...added, { ...draft, space: draft.space.trim() || wholeHome, text: draft.text.trim() }])
    setDraft({ ...draft, text: '' })
    setAdding(false)
  }

  async function confirm(name: string): Promise<ShareView> {
    try {
      const view = await needsApi.confirm(token, { name, seen: needs.seen, notes: noteInputs, added: additions })
      startOver()
      setRefused(null)
      setSent(true)
      return view
    } catch (failure) {
      if (!(failure instanceof ApiError && failure.status === 409)) {
        throw failure
      }
      const view = (await api.getShare(token)) as ShareView
      if (!view.needs || view.needs.seen === needs.seen) {
        throw failure
      }
      setSent(false)
      setRefused(reviewRefusal(needs, view.needs, notes))
      setAmending(additions.length + noteInputs.length > 0)
      return view
    }
  }

  return (
    <section className="stack">
      <h2 ref={top} tabIndex={-1}>
        {confirmed && !awaiting ? `需求清單（第 ${confirmed.version} 版）` : '請確認需求清單'}
      </h2>
      {refused && <RefusedNotice refused={refused} />}
      {confirmed && !awaiting && (
        <p className="notice notice--done" role="status">
          {sent && '已送出，設計師會收到通知。'}
          {confirmed.confirmedBy} 於 {formatDateTime(confirmed.confirmedAt)} 確認。
        </p>
      )}
      {awaiting && !refused && !confirmed && <p>設計師把您說過的需求整理在這裡。請看有沒有漏掉或寫錯，可以寫備註、補上沒列到的，看完按最下面的確認。</p>}
      {changes.length > 0 && !refused && confirmed && (
        <div className="notice notice--warning need-notice">
          <p>您上次確認（第 {confirmed.version} 版）之後，設計師改了：</p>
          <ChangeList changes={changes} />
        </div>
      )}
      {lines.length === 0 && <p className="muted">目前沒有列出需求。</p>}
      {groupBySpace(lines).map((group) => (
        <section key={group.space} className="need-group" aria-label={group.space}>
          <h3>{group.space}</h3>
          <ul className="group">
            {group.lines.map((line) => (
              <li key={line.id} className="group__item">
                <p className="need-line">
                  <span className="group__title">{line.text}</span> <NeedPriorityBadge priority={line.priority} />
                </p>
                {line.skipReason && <p className="muted">這次不做：{line.skipReason}</p>}
                {editing ? (
                  <NoteField line={line} note={notes[line.id]} onChange={(note) => setNotes({ ...notes, [line.id]: note })} />
                ) : (
                  line.note && <p className="pre-wrap">您的備註：{line.note}</p>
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
            {added.map((need, index) => (
              <li key={`${need.space}-${need.text}`} className="group__item">
                <div className="row">
                  <p className="need-line">
                    <span className="group__title">{needTitle(need)}</span> <NeedPriorityBadge priority={need.priority} />
                  </p>
                  <button type="button" className="button button--secondary button--small" aria-label={`拿掉：${needTitle(need)}`} onClick={() => setAdded(added.filter((_, other) => other !== index))}>
                    拿掉
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {editing && !adding && !draft.text && added.length < maxClientAdditions && (
        <button type="button" className="button button--secondary" onClick={() => setAdding(true)}>
          ＋ 補上沒列到的需求
        </button>
      )}
      {editing && (adding || draft.text) && (
        <section className="card stack" aria-label="補上沒列到的需求">
          <NeedFields
            value={draft}
            spaces={spaceChoices(lines.map(({ space }) => space))}
            textLabel="還想要什麼"
            placeholder="例：玄關要能坐著穿鞋"
            onChange={(value) => {
              setDraft(value)
              setAddError('')
            }}
          />
          <ErrorText message={addError} />
          <div className="button-row button-row--split">
            <button
              type="button"
              className="button button--quiet"
              onClick={() => {
                setDraft({ ...draft, text: '' })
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
        <ConfirmForm
          label={confirmLabel(awaiting, additions.length, noteInputs.length)}
          hint="確認後，設計師會照這份清單做設計和報價。這不是報價單，要做哪些、多少錢，以報價單為準；之後想加減都可以再說。"
          blocker={!awaiting && additions.length + noteInputs.length === 0 ? '還沒寫要補充的內容。' : ''}
          onConfirm={confirm}
          onUpdated={onUpdated}
        />
      )}
      {!editing && lines.length > 0 && (
        <button type="button" className="button button--secondary no-print" onClick={() => setAmending(true)}>
          想再補充或寫備註
        </button>
      )}
      {awaiting && confirmed && (
        <details>
          <summary>
            上次確認的第 {confirmed.version} 版（{confirmed.confirmedBy} 於 {formatDateTime(confirmed.confirmedAt)}）
          </summary>
          <NeedVersion lines={confirmed.lines} />
        </details>
      )}
    </section>
  )
}

export default NeedsView
