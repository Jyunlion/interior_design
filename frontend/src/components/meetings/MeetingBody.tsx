import { useState } from 'react'
import { meetingHighlights, type MeetingPoint } from '../../lib/meetingHighlights.ts'

function Points({ points }: { points: MeetingPoint[] }) {
  return (
    <ul className="meeting-points">
      {points.map(({ about, text }, at) => (
        <li key={at}>
          {about && <span className="meeting-points__about">{about}：</span>}
          {text}
        </li>
      ))}
    </ul>
  )
}

function MeetingBody({ body, about }: { body: string; about: string }) {
  const [open, setOpen] = useState(false)
  const { decided, changed, later, whole } = meetingHighlights(body)
  const action = open ? '收起' : '看全文'
  return (
    <>
      {open ? (
        <p className="pre-wrap">{body}</p>
      ) : (
        <>
          {decided.length > 0 && <Points points={decided} />}
          {changed.length > 0 && (
            <div className="meeting-changed">
              <span className="muted">這次改了</span>
              <Points points={changed} />
            </div>
          )}
        </>
      )}
      {!whole && (
        <button type="button" className="meeting-more" aria-expanded={open} aria-label={`${action}：${about}`} onClick={() => setOpen(!open)}>
          {action}
          {!open && later > 0 && <span className="muted">還沒決定 {later} 件</span>}
        </button>
      )}
    </>
  )
}

export default MeetingBody
