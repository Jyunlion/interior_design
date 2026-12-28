import { useState } from 'react'
import { Link } from 'react-router'
import type { CashFlow } from '../../api/types.ts'
import { itemLink, type CashFlowMode } from '../../lib/cashFlow.ts'
import { collectable, collectNote, rescueBy, rescueText, type DayBalance } from '../../lib/cashPicture.ts'
import { foldRows } from '../../lib/foldRows.ts'
import Money from '../Money.tsx'
import MoreRows from '../MoreRows.tsx'

const shownRows = 3

type Props = { flow: CashFlow; days: DayBalance[]; firstShort: number; mode: CashFlowMode }

function CashRescue({ flow, days, firstShort, mode }: Props) {
  const [allShown, setAllShown] = useState(false)
  const items = collectable(flow)
  const { first, hidden } = foldRows(items, shownRows)
  const text = rescueText(rescueBy(days, items, firstShort, mode), items, days[firstShort].on, flow.today)
  return (
    <section className="stack cash-rescue" aria-label="現在可以收的錢">
      <h2 className="section-title">
        現在可以收的錢
        {items.length > 0 && <Money amount={items.reduce((sum, { amount }) => sum + amount, 0)} />}
      </h2>
      <p>{text}</p>
      {items.length > 0 && (
        <ul className="group">
          {(allShown ? items : first).map((item, index) => (
            <li key={`${item.kind}-${item.caseId}-${item.milestoneId ?? index}`}>
              <Link className="group__link" to={itemLink(item)}>
                <span className="group__main">
                  <span className="group__title">
                    {item.caseName}・{item.label}
                  </span>
                  <span className={item.overdue ? 'text-danger' : 'muted'}>{collectNote(item)}</span>
                </span>
                <Money amount={item.amount} />
              </Link>
            </li>
          ))}
          <MoreRows hidden={hidden} unit="筆" open={allShown} onToggle={() => setAllShown(!allShown)} />
        </ul>
      )}
    </section>
  )
}

export default CashRescue
