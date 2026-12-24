import { useState } from 'react'
import type { AgendaLine, Case, MeetingAgenda } from '../api/types.ts'
import { todayInTaipei } from '../lib/format.ts'
import { agendaAsks, agendaMessage } from '../lib/agendaAsks.ts'
import { isDiscussed } from '../lib/meetingAgenda.ts'
import ShareActions from './ShareActions.tsx'

type Props = { caseData: Case; next: MeetingAgenda['next']; lines: AgendaLine[]; onClose: () => void }

function AgendaShare({ caseData, next, lines, onClose }: Props) {
  const [added, setAdded] = useState<string[]>([])
  const open = lines.filter((line) => line.outcome === 'later' || !isDiscussed(line))
  const held = open.filter(({ forClient }) => !forClient)
  const asks = agendaAsks(open.filter(({ key, forClient }) => forClient || added.includes(key)))

  function toggle(key: string) {
    setAdded((current) => (current.includes(key) ? current.filter((other) => other !== key) : [...current, key]))
  }

  const choices = held.length > 0 && (
    <div className="agenda-share" role="group" aria-label="還沒給業主看過的，點了才會放進去">
      <p className="muted">還沒給業主看過的，點了才會放進去：</p>
      {held.map(({ key, title }) => (
        <button key={key} type="button" className={`agenda-share__choice${added.includes(key) ? ' agenda-share__choice--added' : ''}`} aria-pressed={added.includes(key)} onClick={() => toggle(key)}>
          {title}
        </button>
      ))}
    </div>
  )
  if (asks.length === 0) {
    return (
      <div className="share-actions">
        <p className="share-actions__title">先選要告訴業主的事</p>
        {choices}
        <div className="share-actions__end">
          <button type="button" className="button button--quiet button--small share-actions__close" onClick={onClose}>
            關閉
          </button>
        </div>
      </div>
    )
  }
  return (
    <ShareActions
      reveal
      title="把這次要談的傳給業主"
      message={agendaMessage(caseData, next, asks, todayInTaipei())}
      extra={
        <>
          <ol className="agenda-share__preview">
            {asks.map(({ text, link }) => (
              <li key={text + link}>
                {text}
                {link && <span className="muted">（附連結）</span>}
              </li>
            ))}
          </ol>
          {choices}
        </>
      }
      onClose={onClose}
    />
  )
}

export default AgendaShare
