import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { UnpaidMoney } from '../../lib/unpaidMoney.ts'
import Money from '../Money.tsx'

type Props = { caseId: number; unpaid: UnpaidMoney; children?: ReactNode }

function UnpaidMoneyNotice({ caseId, unpaid: { asked, notAsked }, children }: Props) {
  return (
    <div className="stack notice notice--warning" role="group" aria-label="還沒收的錢">
      <p>
        <strong>
          這案還有 <Money amount={asked + notAsked} /> 沒收
        </strong>
      </p>
      {asked > 0 && (
        <p>
          已請款 <Money amount={asked} />：封存後還是列在收支頁和月報，標「已封存」。
        </p>
      )}
      {notAsked > 0 && (
        <p>
          還沒請款 <Money amount={notAsked} />：封存後不會再提醒你請款。
        </p>
      )}
      <div className="button-row">
        <Link className="button button--secondary" to={`/cases/${caseId}?tab=payments`}>
          先去帳務收款
        </Link>
        {children}
      </div>
    </div>
  )
}

export default UnpaidMoneyNotice
