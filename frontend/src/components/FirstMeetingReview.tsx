import { Link } from 'react-router'
import type { FirstMeeting, FirstMeetingFields, NeedPriority } from '../api/types.ts'
import { groupBySpace } from '../lib/clientList.ts'
import { type MeetingConflict, type MeetingOutcome, pickedNeedsOf, type ReviewChoices } from '../lib/firstMeetingNeeds.ts'
import { isAvoided, priorityLabel } from '../lib/needs.ts'
import NeedPriorityBadge from './NeedPriorityBadge.tsx'
import { needsPath } from '../lib/casePlaces.ts'

const priorityCycle: NeedPriority[] = ['must', 'want', 'budget']
const seenByClient: (keyof FirstMeetingFields)[] = ['startOn', 'finishOn']

type Props = {
  caseId: number
  meeting: FirstMeeting
  outcome: MeetingOutcome
  declined: string[]
  choices: ReviewChoices
  onChoose: (choices: ReviewChoices) => void
}

function Conflicts({ caseId, conflicts }: { caseId: number; conflicts: MeetingConflict[] }) {
  return (
    <section className="card stack" aria-label="寫的不一樣，沒有改">
      <h2 className="section-title">寫的不一樣，沒有改</h2>
      <ul className="ask-conflicts">
        {conflicts.map(({ what, listed, asked }) => (
          <li key={`${what}${asked}`}>
            {listed}，這次問到「{asked}」
            <Link to={what === '需求' ? needsPath(caseId) : `/cases/${caseId}/edit`}>{what === '需求' ? '改需求清單' : `改${what}`}</Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function FirstMeetingReview({ caseId, meeting, outcome: { needs, fills, conflicts }, declined, choices, onChoose }: Props) {
  const flip = (key: string) => onChoose({ ...choices, flipped: choices.flipped.includes(key) ? choices.flipped.filter((other) => other !== key) : [...choices.flipped, key] })
  const { picked } = pickedNeedsOf(needs, declined, choices)
  if (needs.length + fills.length + conflicts.length === 0) {
    return (
      <div className="empty stack">
        <p>{meeting.needs.length > 0 ? '問到的都在需求清單裡了。' : '還沒有可以整理的答案。'}</p>
        {meeting.needs.length > 0 && (
          <Link className="button button--secondary" to={needsPath(caseId)}>
            看需求清單
          </Link>
        )}
      </div>
    )
  }
  return (
    <>
      {fills.length > 0 && (
        <section className="card stack" aria-label="填進案件資料">
          <h2 className="section-title">填進案件資料</h2>
          {fills.map(({ field, label, text, value }) => {
            const isDate = seenByClient.includes(field)
            const chosen = !choices.flipped.includes(field)
            return (
              <div key={field} className="ask-fill">
                <label className="checkbox">
                  <input type="checkbox" checked={chosen} onChange={() => flip(field)} />
                  <span>
                    {label}
                    {!isDate && ` ${text}`}
                  </span>
                </label>
                {isDate && (
                  <input
                    className="input"
                    type="date"
                    aria-label={label}
                    disabled={!chosen}
                    value={choices.dates[field] ?? String(value)}
                    onChange={(event) => onChoose({ ...choices, dates: { ...choices.dates, [field]: event.target.value } })}
                  />
                )}
              </div>
            )
          })}
          {fills.some(({ field }) => seenByClient.includes(field)) && <p className="hint">開工和完工日，業主的連結、報價和合約都會寫。</p>}
        </section>
      )}
      {needs.length > 0 && (
        <section className="card stack" aria-label="加進需求清單">
          <h2 className="section-title">加進需求清單</h2>
          {groupBySpace(needs).map((group) => (
            <fieldset key={group.space} className="need-import">
              <legend>{group.space}</legend>
              {group.lines.map((need) => {
                const key = need.sourceKey
                const priority = choices.priorities[key] ?? need.priority
                const next = priorityCycle[(priorityCycle.indexOf(priority) + 1) % priorityCycle.length]
                return (
                  <div key={key} className="ask-need">
                    <label className="checkbox">
                      <input type="checkbox" checked={picked.some(({ sourceKey }) => sourceKey === key)} onChange={() => flip(key)} />
                      <span>{need.text}</span>
                    </label>
                    {priority === 'fact' || isAvoided({ ...need, priority }) ? (
                      <NeedPriorityBadge need={{ ...need, priority }} />
                    ) : (
                      <button
                        type="button"
                        className="ask-need__priority"
                        aria-label={`${need.text}：${priorityLabel(priority)}，改成${priorityLabel(next)}`}
                        onClick={() => onChoose({ ...choices, priorities: { ...choices.priorities, [key]: next } })}
                      >
                        <NeedPriorityBadge need={{ ...need, priority }} />
                      </button>
                    )}
                  </div>
                )
              })}
            </fieldset>
          ))}
        </section>
      )}
      {conflicts.length > 0 && <Conflicts caseId={caseId} conflicts={conflicts} />}
    </>
  )
}

export default FirstMeetingReview
