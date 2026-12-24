import type { ProposalItem, ProposalReaction } from '../api/types.ts'
import { reactionLabels, reactions } from '../lib/proposals.ts'

const heart = 'M12 20.3S3.5 15.4 3.5 9.3A4.6 4.6 0 0 1 12 6.8a4.6 4.6 0 0 1 8.5 2.5c0 6.1-8.5 11-8.5 11z'
const circle = 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z'
const cross = 'M9 9l6 6M15 9l-6 6'

export function MarkIcon({ reaction }: { reaction: ProposalReaction }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      {reaction === 'like' ? (
        <path d={heart} />
      ) : (
        <>
          <path d={circle} />
          <path className="photo-mark__cross" d={cross} />
        </>
      )}
    </svg>
  )
}

type Props = {
  label: string
  picked: ProposalReaction | undefined
  worded: boolean
  onMark: (reaction: ProposalReaction) => void
}

function PhotoMarks({ label, picked, worded, onMark }: Props) {
  return (
    <div className="photo-marks no-print" role="group" aria-label={label}>
      {reactions.map((reaction) => (
        <button key={reaction} type="button" className={`photo-mark photo-mark--${reaction}`} aria-pressed={picked === reaction} onClick={() => onMark(reaction)}>
          <MarkIcon reaction={reaction} />
          <span className={worded || picked === reaction ? undefined : 'visually-hidden'}>{reactionLabels[reaction]}</span>
        </button>
      ))}
    </div>
  )
}

export function MarkedAs({ item: { reaction, reactionInPerson } }: { item: ProposalItem }) {
  return (
    reaction && (
      <p className={`photo-marked photo-marked--${reaction}`}>
        <MarkIcon reaction={reaction} />
        <span>
          {reactionLabels[reaction]}
          {reactionInPerson && '（當面）'}
        </span>
      </p>
    )
  )
}

export default PhotoMarks
