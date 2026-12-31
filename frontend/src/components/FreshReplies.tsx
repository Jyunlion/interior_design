import { useState } from 'react'
import { Link } from 'react-router'
import type { Activity } from '../api/types.ts'
import { activityPath, activityTitle } from '../lib/activityText.ts'
import { foldRows } from '../lib/foldRows.ts'
import { formatNearDateTime, wholeAmounts } from '../lib/format.ts'
import ActivityRow from './ActivityRow.tsx'
import MoreRows from './MoreRows.tsx'
import '../styles/fresh-replies.css'

const listedFirst = 6

const leadsStraight = ({ appointment, nextTrade }: Activity) => !appointment && !nextTrade

function Newest({ reply }: { reply: Activity }) {
  return (
    <span className="group__main">
      <span className="fresh-replies__title">
        <span className="fresh-replies__label">剛回你的</span> {wholeAmounts(activityTitle(reply))}
      </span>
      <span className="muted">{[reply.caseName, formatNearDateTime(reply.at)].filter(Boolean).join('・')}</span>
    </span>
  )
}

function FreshReplies({ replies }: { replies: Activity[] }) {
  const [open, setOpen] = useState(false)
  const [all, setAll] = useState(false)
  const { first, hidden } = foldRows(replies, listedFirst)
  if (replies.length === 0) {
    return null
  }
  const [newest] = replies
  if (replies.length === 1 && leadsStraight(newest)) {
    return (
      <Link className="fresh-replies fresh-replies__row" to={activityPath(newest)}>
        <Newest reply={newest} />
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </Link>
    )
  }
  return (
    <div className="fresh-replies">
      <button type="button" className="fresh-replies__row" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <span className="group__main fresh-replies__label">剛回你的</span> : <Newest reply={newest} />}
        <span className="fresh-replies__count">
          {replies.length} 則<span aria-hidden="true">{open ? ' ▴' : ' ▾'}</span>
        </span>
      </button>
      {open && (
        <ul className="fresh-replies__list" aria-label="剛回你的">
          {(all ? replies : first).map((reply, index) => (
            <li key={`${reply.kind}-${reply.at}-${index}`}>
              <ActivityRow activity={reply} grouped={false} />
            </li>
          ))}
          <MoreRows hidden={hidden} open={all} unit="則" onToggle={() => setAll(!all)} />
        </ul>
      )}
    </div>
  )
}

export default FreshReplies
