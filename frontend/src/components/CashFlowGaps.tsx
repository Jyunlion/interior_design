import { Link } from 'react-router'
import type { MissingCost, UndatedOutgoing } from '../api/types.ts'
import { missingByCase, undatedByCase, undatedTotal, type CaseGap } from '../lib/cashFlowGaps.ts'
import Money from './Money.tsx'
import MoneyFold from './MoneyFold.tsx'

function GapList({ gaps }: { gaps: CaseGap[] }) {
  return (
    <ul className="group">
      {gaps.map((gap) => (
        <li key={gap.caseId}>
          <Link className="group__link" to={gap.to}>
            <span className="group__main">
              <span className="group__title">{gap.caseName}</span>
              {gap.lines.map((line) => (
                <span key={line} className="muted">
                  {line}
                </span>
              ))}
            </span>
            {gap.amount > 0 && <Money amount={gap.amount} />}
          </Link>
        </li>
      ))}
    </ul>
  )
}

function CashFlowGaps({ undated, missing }: { undated: UndatedOutgoing[]; missing: MissingCost[] }) {
  return (
    <>
      {undated.length > 0 && (
        <MoneyFold
          title="沒有付款日的支出"
          count={undated.length}
          total={undatedTotal(undated)}
          hint="沒算進每週。排進場或填到貨日就會列入；已經做完的，填議定工錢或記支出後會更新。"
        >
          <GapList gaps={undatedByCase(undated)} />
        </MoneyFold>
      )}
      {missing.length > 0 && (
        <MoneyFold title={`不知道成本的工種 ${missing.length} 個`} hint="不知道的部分沒算進支出，實際會付更多。填報價成本、談好工錢或記下材料費就會列入。">
          <GapList gaps={missingByCase(missing)} />
        </MoneyFold>
      )}
    </>
  )
}

export default CashFlowGaps
