import { Link } from 'react-router'
import type { FirstMeeting, FirstMeetingFields, NeedPriority } from '../api/types.ts'
import { groupBySpace } from '../lib/clientList.ts'
import { type KeptAnswer, type MeetingConflict, type MeetingOutcome, pickedNeedsOf, type ReviewChoices } from '../lib/firstMeetingNeeds.ts'
import { isAvoided, needBadge } from '../lib/needs.ts'
import NeedPriorityBadge from './NeedPriorityBadge.tsx'
import { needsPath } from '../lib/casePlaces.ts'

const priorityCycle: NeedPriority[] = ['must', 'want', 'budget']
const avoidedCycle: NeedPriority[] = ['must', 'want']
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

function KeptAnswers({ kept }: { kept: KeptAnswer[] }) {
  return (
    <section className="card stack" aria-label="只留在這裡，不會變成需求">
      <h2 className="section-title">只留在這裡，不會變成需求</h2>
      <p className="hint">業主看不到。要讓業主確認的，請自己加進需求清單。</p>
      <ul className="ask-kept">
        {kept.map(({ ask, text }) => (
          <li key={ask}>
            <span className="muted">{ask}</span> {text}
          </li>
        ))}
      </ul>
    </section>
  )
}

function FirstMeetingReview({ caseId, meeting, outcome: { needs, fills, conflicts, kept }, declined, choices, onChoose }: Props) {
  const flip = (key: string) => onChoose({ ...choices, flipped: choices.flipped.includes(key) ? choices.flipped.filter((other) => other !== key) : [...choices.flipped, key] })
  const { picked } = pickedNeedsOf(needs, declined, choices)
  if (needs.length + fills.length + conflicts.length === 0) {
    return (
      <>
        <div className="empty stack">
          <p>{meeting.needs.length > 0 ? '能變成需求的都在需求清單裡了。' : kept.length > 0 ? '問到的都不用加進需求清單。' : '還沒有可以整理的答案。'}</p>
          {meeting.needs.length > 0 && (
            <Link className="button button--secondary" to={needsPath(caseId)}>
              看需求清單
            </Link>
          )}
        </div>
        {kept.length > 0 && <KeptAnswers kept={kept} />}
      </>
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
                const cycle = isAvoided({ ...need, priority }) ? avoidedCycle : priorityCycle
                const next = cycle[(cycle.indexOf(priority) + 1) % cycle.length]
                const labelOf = (level: NeedPriority) => needBadge({ ...need, priority: level }).label
                return (
                  <div key={key} className="ask-need">
                    <label className="checkbox">
                      <input type="checkbox" checked={picked.some(({ sourceKey }) => sourceKey === key)} onChange={() => flip(key)} />
                      <span>{need.text}</span>
                    </label>
                    {priority === 'fact' ? (
                      <NeedPriorityBadge need={{ ...need, priority }} />
                    ) : (
                      <button
                        type="button"
                        className="ask-need__priority"
                        aria-label={`${need.text}：${labelOf(priority)}，改成${labelOf(next)}`}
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
      {kept.length > 0 && <KeptAnswers kept={kept} />}
    </>
  )
}

export default FirstMeetingReview
