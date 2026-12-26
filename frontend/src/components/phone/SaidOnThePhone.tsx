import type { PhoneAgreement } from '../../api/types.ts'
import { formatNearDate } from '../../lib/format.ts'
import '../../styles/phone-agreements.css'

type Props = { agreements: PhoneAgreement[]; crewName: string }

function SaidOnThePhone({ agreements, crewName }: Props) {
  return (
    <div className="claim-pay__phone" role="group" aria-label="電話講好的">
      <strong>電話講好的</strong>
      <ul>
        {agreements.map((agreement) => (
          <li key={agreement.id}>
            {agreement.text}{' '}
            <span className="muted">
              {formatNearDate(agreement.agreedAt)}
              {agreement.crewName !== crewName && agreement.crewName && `・和${agreement.crewName}講的`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default SaidOnThePhone
