import type { ProposalReaction } from '../api/types.ts'

const heart = 'M12 20.3S3.5 15.4 3.5 9.3A4.6 4.6 0 0 1 12 6.8a4.6 4.6 0 0 1 8.5 2.5c0 6.1-8.5 11-8.5 11z'
const circle = 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z'
const cross = 'M9 9l6 6M15 9l-6 6'

function MarkIcon({ reaction }: { reaction: ProposalReaction }) {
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

export default MarkIcon
