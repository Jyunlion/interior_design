import type { ProposalItem, ProposalReaction } from '../api/types.ts'
import { reactionLabels, reactions } from '../lib/proposals.ts'
import MarkIcon from './MarkIcon.tsx'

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
