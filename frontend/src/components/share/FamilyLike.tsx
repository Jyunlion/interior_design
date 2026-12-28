import { likedBy, whoSaid, type Subject } from '../../lib/family.ts'
import type { Family } from '../../lib/useFamily.ts'
import FamilyNames from '../FamilyNames.tsx'
import MarkIcon from '../MarkIcon.tsx'

type Props = { family: Family; subject: Subject; name: string; onToggle: () => void }

function FamilyLike({ family: { member, opinions }, subject, name, onToggle }: Props) {
  const names = whoSaid(opinions, subject)
  const liked = names.includes(member)
  if (!member && names.length === 0) {
    return null
  }
  return (
    <div className="family-like">
      <FamilyNames text={likedBy(names)} />
      {member && (
        <button type="button" className="family-like__button" aria-pressed={liked} aria-label={`喜歡：${name}`} onClick={onToggle}>
          <MarkIcon reaction="like" />
          喜歡
        </button>
      )}
    </div>
  )
}

export default FamilyLike
