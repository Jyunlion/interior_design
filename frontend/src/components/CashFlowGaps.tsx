import { useState } from 'react'
import { Link } from 'react-router'
import type { CashFlow, NotIncludedAmount } from '../api/types.ts'
import { leftOutOf, leftOutRows, missingByCase, undatedByCase, undatedTotal, type CaseGap } from '../lib/cashFlowGaps.ts'
import { foldRows } from '../lib/foldRows.ts'
import { sumOf } from '../lib/moneyDue.ts'
import Money from './Money.tsx'
import MoneyFold from './MoneyFold.tsx'
import MoreRows from './MoreRows.tsx'

const shownRows = 8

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

function LeftOutFold({ title, left }: { title: string; left: NotIncludedAmount[] }) {
  const [allShown, setAllShown] = useState(false)
  if (left.length === 0) {
    return null
  }
  const rows = leftOutRows(left)
  const { first, hidden } = foldRows(rows, shownRows)
  return (
    <MoneyFold title={title} count={left.length} total={sumOf(left)}>
      <ul className="group">
        {(allShown ? rows : first).map(({ title: name, note, amount, to }, index) => (
          <li key={`${to}-${index}`}>
            <Link className="group__link" to={to}>
              <span className="group__main">
                <span className="group__title">{name}</span>
                <span className="muted">{note}</span>
              </span>
              <Money amount={amount} />
            </Link>
          </li>
        ))}
        <MoreRows hidden={hidden} unit="筆" open={allShown} onToggle={() => setAllShown(!allShown)} />
      </ul>
    </MoneyFold>
  )
}

function CashFlowGaps({ flow }: { flow: CashFlow }) {
  const { undatedOut: undated, missingCosts: missing, days } = flow
  const { income, archived, laterSpending } = leftOutOf(flow.notIncluded)
  return (
    <>
      <LeftOutFold title={`${days} 天內收不到的錢`} left={income} />
      <LeftOutFold title="封存案件還沒收的錢" left={archived} />
      <LeftOutFold title={`${days} 天後才付的支出`} left={laterSpending} />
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
