import type { ProposalReaction } from '../../api/types.ts'
import { reactionLabels, reactions } from '../../lib/proposals.ts'

type Props = {
  label: string
  reaction: ProposalReaction | ''
  onMark?: (reaction: ProposalReaction) => void
}

function Marks({ label, reaction, onMark }: Props) {
  if (!onMark) {
    return reaction ? <span className={`badge ${reaction === 'like' ? 'badge--confirmed' : 'badge--rejected'}`}>{reactionLabels[reaction]}</span> : null
  }
  return (
    <div className="present__marks" role="group" aria-label={label}>
      {reactions.map((choice) => (
        <button key={choice} type="button" className={`proposal-mark proposal-mark--${choice}`} aria-pressed={reaction === choice} onClick={() => onMark(choice)}>
          {reactionLabels[choice]}
        </button>
      ))}
    </div>
  )
}

export default Marks
