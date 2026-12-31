import { useState } from 'react'
import { type OwedGroup, remindersByRow, sumOf, unreportedDue } from '../../lib/moneyDue.ts'
import { foldRows } from '../../lib/foldRows.ts'
import { useWideScreen } from '../../lib/useWideScreen.ts'
import Money from '../Money.tsx'
import MoreRows from '../MoreRows.tsx'
import { OwedListRow, type OwedRowProps, OwedTableRow } from './OwedRow.tsx'

const calmRowsShown = 6

type Props = { groups: OwedGroup[] } & Omit<OwedRowProps, 'receivable' | 'remindTogether' | 'dueTogether' | 'sendsFirst'>

function OwedMoney({ groups, ...row }: Props) {
  const wide = useWideScreen()
  const [allShown, setAllShown] = useState(false)
  const sendsFirst = groups.find(({ late }) => late)?.items.find((item) => !item.transferReported)?.milestoneId
  const everyItem = groups.flatMap(({ items }) => items)
  const reminders = remindersByRow(everyItem)
  const Row = wide ? OwedTableRow : OwedListRow

  const shown = groups.map((group) => {
    const { first, hidden } = group.late ? { first: group.items, hidden: 0 } : foldRows(group.items, calmRowsShown)
    return {
      ...group,
      total: sumOf(group.items),
      more: <MoreRows hidden={hidden} open={allShown} onToggle={() => setAllShown(!allShown)} unit="筆" />,
      hidden,
      rows: (allShown ? group.items : first).map((item) => <Row key={item.milestoneId} receivable={item} remindTogether={reminders.get(item.milestoneId) ?? []} dueTogether={unreportedDue(everyItem, item.caseId)} sendsFirst={item.milestoneId === sendsFirst} {...row} />),
    }
  })

  if (!wide) {
    return shown.map(({ anchor, title, items, total, rows, more, late }) => (
      <div key={anchor} id={anchor} className="stack owed-group" role="group" aria-label={title}>
        <h3 className="section-title">
          <span>
            {title} <span className="muted">{items.length} 筆</span>
          </span>
          <Money amount={total} />
        </h3>
        <ul className={`group${late ? ' money-act' : ''}`}>
          {rows}
          {more}
        </ul>
      </div>
    ))
  }

  return (
    <div className="owed-table__frame">
      <table className="owed-table">
        <colgroup>
          <col />
          <col className="owed-table__col--name" />
          <col className="owed-table__col--amount" />
          <col className="owed-table__col--due" />
          <col className="owed-table__col--contact" />
          <col className="owed-table__col--actions" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">案件</th>
            <th scope="col">期別</th>
            <th scope="col" className="owed-table__number">
              金額
            </th>
            <th scope="col" className="owed-table__short">
              期限
            </th>
            <th scope="col">最近聯絡</th>
            <td />
          </tr>
        </thead>
        {shown.map(({ anchor, title, items, total, rows, more, hidden }) => (
          <tbody key={anchor} id={anchor}>
            <tr className="owed-table__group">
              <th scope="rowgroup" colSpan={2}>
                {title} <span className="muted">{items.length} 筆</span>
              </th>
              <td className="owed-table__number">
                <Money amount={total} />
              </td>
              <td colSpan={3} />
            </tr>
            {rows}
            {hidden > 0 && (
              <tr>
                <td colSpan={6}>
                  <ul className="owed-table__more">{more}</ul>
                </td>
              </tr>
            )}
          </tbody>
        ))}
      </table>
    </div>
  )
}

export default OwedMoney
