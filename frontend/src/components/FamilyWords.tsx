import type { FamilyComment } from '../lib/family.ts'
import '../styles/family.css'

function FamilyWords({ comments }: { comments: FamilyComment[] }) {
  if (comments.length === 0) {
    return null
  }
  return (
    <ul className="family-words" aria-label="家人留的話">
      {comments.map(({ member, comment }) => (
        <li key={member}>
          <strong>{member}</strong>：{comment}
        </li>
      ))}
    </ul>
  )
}

export default FamilyWords
