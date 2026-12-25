import type { FamilyOpinion, ProposalOption } from '../api/types.ts'
import { proposalSummaries } from '../lib/family.ts'
import '../styles/family.css'

function ProposalFamily({ options, opinions }: { options: ProposalOption[]; opinions: FamilyOpinion[] }) {
  return (
    <ul className="family-words" aria-label="家人的意見">
      {proposalSummaries(options, opinions).map(({ member, says, comment }) => (
        <li key={member}>
          <strong>{member}</strong>
          {says && `：${says}`}
          {comment && <div>「{comment}」</div>}
        </li>
      ))}
    </ul>
  )
}

export default ProposalFamily
