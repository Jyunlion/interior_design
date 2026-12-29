import { type ReactNode, useState } from 'react'
import { maxListNote } from '../../lib/clientList.ts'
import type { LineMark } from '../../lib/clientRooms.ts'

type Props = {
  title: string
  label: string
  example: string
  saved: string
  typed: string | undefined
  mark: LineMark | undefined
  undecided: boolean
  onNote?: (note: string) => void
  children: ReactNode
}

function NoteText({ saved, typed }: { saved: string; typed: string | undefined }) {
  const note = (typed ?? saved).trim()
  const unsent = note !== saved
  if (!note && !unsent) {
    return null
  }
  return (
    <p className="client-row__note pre-wrap">
      您的備註{unsent && '（還沒送出）'}：{note || '拿掉'}
    </p>
  )
}

function ClientListRow({ title, label, example, saved, typed, mark, undecided, onNote, children }: Props) {
  const [open, setOpen] = useState(false)
  const writing = open && Boolean(onNote)
  const noted = Boolean((typed ?? saved).trim())
  return (
    <li className="client-row">
      <div className="client-row__body">
        <div className="client-row__text">
          {(mark || undecided) && (
            <span className="client-row__marks">
              {mark && <span className="badge badge--warning">{mark === 'new' ? '新加的' : '改過'}</span>}
              {undecided && <span className="badge badge--warning">還沒定</span>}
            </span>
          )}
          {children}
          {!writing && <NoteText saved={saved} typed={onNote && typed} />}
        </div>
        {onNote && (
          <span className="client-row__cue no-print" aria-hidden="true">
            {open ? '收起' : noted ? '改備註' : '＋ 備註'}
          </span>
        )}
        {onNote && <button type="button" className="client-row__tap" aria-expanded={open} aria-label={`${saved || typed ? '修改備註' : '寫備註'}：${title}`} onClick={() => setOpen(!open)} />}
      </div>
      {writing && (
        <label className="field client-row__field">
          <span>備註（{label}）</span>
          <textarea className="input need-note__input" rows={2} maxLength={maxListNote} autoFocus value={typed ?? saved} placeholder={example} onChange={(event) => onNote?.(event.target.value)} />
        </label>
      )}
    </li>
  )
}

export default ClientListRow
