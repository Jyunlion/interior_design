import { useId, useState } from 'react'
import type { AgendaLine } from '../api/types.ts'
import { todayInTaipei } from '../lib/format.ts'
import { type AgendaGroup, agendaGroups, isWritten, lineDetail, pickReason } from '../lib/meetingAgenda.ts'

const longestOpenGroup = 5

type PickProps = { busy: boolean; onPick: (lines: AgendaLine[], picked: boolean) => void }

function PickRow({ line, busy, onPick }: PickProps & { line: AgendaLine }) {
  const { reason, rest } = line.picked ? pickReason(line, todayInTaipei()) : { reason: '', rest: line.leaving ? '這次不談，整理成會議紀錄後就不再列出' : lineDetail(line, todayInTaipei()) }
  return (
    <li>
      <button type="button" className="agenda-pick" aria-pressed={line.picked} disabled={busy || isWritten(line)} onClick={() => onPick([line], !line.picked)}>
        <span className="agenda-pick__box" aria-hidden="true">
          {line.picked && '✓'}
        </span>
        <span className="agenda-pick__text">
          <span className="agenda-pick__title">{line.title}</span>
          {(reason || rest) && (
            <span className="muted">
              {reason && <strong className="agenda-pick__reason">{reason}</strong>}
              {reason && rest && '・'}
              {rest}
            </span>
          )}
        </span>
        {isWritten(line) && <span className="agenda-pick__state">已記</span>}
      </button>
    </li>
  )
}

function PickGroup({ group, busy, onPick }: PickProps & { group: AgendaGroup }) {
  const titleId = useId()
  const { label, lines } = group
  const long = lines.length > longestOpenGroup
  const [open, setOpen] = useState(!long)
  const chosen = lines.filter(({ picked }) => picked)
  const count = chosen.length
  const names = (count > 0 ? chosen : lines).map(({ title }) => title).join('、')
  const all = count === lines.length
  const removable = !lines.every(isWritten)
  return (
    <section className="agenda-group" aria-labelledby={titleId}>
      <div className="agenda-group__head">
        <h2 id={titleId} className="agenda-group__title">
          {label}
          <span className="muted">
            {lines.length} 件{count > 0 && `，要談 ${count} 件`}
          </span>
        </h2>
        {lines.length > 1 && removable && (
          <button type="button" className="button button--secondary button--small" disabled={busy} aria-label={`${all ? '整組拿掉' : '整組加入'}：${label}`} onClick={() => onPick(lines, !all)}>
            {all ? '整組拿掉' : '整組加入'}
          </button>
        )}
      </div>
      {open && (
        <ul className="group">
          {lines.map((line) => (
            <PickRow key={line.key} line={line} busy={busy} onPick={onPick} />
          ))}
        </ul>
      )}
      {long && (
        <button type="button" className="agenda-group__more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {!open && <span className={`agenda-group__names${count > 0 ? ' agenda-group__names--chosen' : ''}`}>{count > 0 ? `要談：${names}` : names}</span>}
          <span className="agenda-group__toggle">
            {open ? '收起 ▴' : '一件一件挑 ▾'}
            <span className="visually-hidden">：{label}</span>
          </span>
        </button>
      )}
    </section>
  )
}

function AgendaPicker({ lines, busy, onPick }: PickProps & { lines: AgendaLine[] }) {
  if (lines.length === 0) {
    return <p className="empty">沒有等業主決定的事。</p>
  }
  return (
    <>
      {agendaGroups(lines).map((group) => (
        <PickGroup key={group.key} group={group} busy={busy} onPick={onPick} />
      ))}
    </>
  )
}

export default AgendaPicker
