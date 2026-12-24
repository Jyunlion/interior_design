import { useState } from 'react'
import type { LineItemView } from '../api/types.ts'
import { formatMoney, formatQuantity, unbrokenMoney } from '../lib/format.ts'
import { groupByTrade, listDetailText, sectionNumber, tradeHeading } from '../lib/items.ts'
import { groupItemsBySpace, usesSpaces } from '../lib/itemSpaces.ts'
import Money from './Money.tsx'
import '../styles/items-table-space.css'
import '../styles/items-table.css'

function SignedMoney({ amount }: { amount: number }) {
  return amount < 0 ? <span className="money">減 {formatMoney(-amount)}</span> : <Money amount={amount} />
}

function totalLabel(total: number, change: boolean, taxed: boolean): string {
  const suffix = taxed ? '（含稅）' : ''
  if (!change || total === 0) {
    return '合計' + suffix
  }
  return (total > 0 ? '合計追加' : '合計減少') + suffix
}

type View = 'trade' | 'space'

const viewLabels: Record<View, string> = { trade: '依工種', space: '依空間' }

function sections(items: LineItemView[], view: View): { heading: string; items: LineItemView[]; subtotal: number }[] {
  return view === 'space'
    ? groupItemsBySpace(items).map((group) => ({ ...group, heading: group.space }))
    : groupByTrade(items).map((group) => ({ ...group, heading: tradeHeading(group.trade) }))
}

type ItemsTableProps = { items: LineItemView[]; total: number; discount?: number; designCredit?: number; tax?: number; change?: boolean }

function ItemsTable({ items, total, discount = 0, designCredit = 0, tax = 0, change = false }: ItemsTableProps) {
  const spaced = usesSpaces(items)
  const [chosen, setChosen] = useState<View>('trade')
  const view = spaced ? chosen : 'trade'
  const groups = sections(items, view)
  const headed = groups.length > 1 || view === 'space'
  const spaceColumn = spaced && view === 'trade'
  const spacer = spaceColumn && <td className="items-table__print-space" />
  return (
    <>
      {spaced && (
        <div className="segmented items-table-view no-print" role="group" aria-label="明細排列方式">
          {(['trade', 'space'] as const).map((option) => (
            <button
              key={option}
              type="button"
              className={`segmented__option${view === option ? ' segmented__option--active' : ''}`}
              aria-pressed={view === option}
              onClick={() => setChosen(option)}
            >
              {viewLabels[option]}
            </button>
          ))}
        </div>
      )}
      <table className="items-table">
        <thead>
          <tr>
            <th>項目</th>
            {spaceColumn && <th className="items-table__print-space">空間</th>}
            <th>數量</th>
            <th>小計</th>
          </tr>
        </thead>
        {groups.map((group, groupIndex) => (
          <tbody key={group.heading}>
            {headed && (
              <tr className="items-table__group">
                <th colSpan={2} scope="rowgroup">
                  {sectionNumber(groupIndex)}、{group.heading}
                </th>
                {spacer}
                <td>
                  <SignedMoney amount={group.subtotal} />
                </td>
              </tr>
            )}
            {group.items.map((item, index) => (
              <tr key={index}>
                <td>
                  {item.quantityMilli < 0 && <span className="badge badge--warning items-table__deduction">減項</span>}
                  {(view === 'space' || !headed) && <span className="muted">{item.trade}</span>} {item.name}
                  {spaceColumn && item.space && <div className="muted items-table__space">{item.space}</div>}
                  {item.listDetail && <div className="muted items-table__detail">{listDetailText(item.listDetail)}</div>}
                  {item.brandModel && <div className="muted">{item.brandModel}</div>}
                  {item.note && <div className="muted">{item.note}</div>}
                </td>
                {spaceColumn && <td className="items-table__print-space">{item.space}</td>}
                <td>
                  {item.quantityMilli < 0 ? '減 ' : ''}
                  {formatQuantity(Math.abs(item.quantityMilli))} {item.unit} × {unbrokenMoney(item.unitPrice)}
                </td>
                <td>
                  <SignedMoney amount={item.amount} />
                </td>
              </tr>
            ))}
          </tbody>
        ))}
        <tfoot>
          {(discount > 0 || designCredit > 0 || tax !== 0) && (
            <tr className="items-table__sub">
              <td colSpan={2}>小計</td>
              {spacer}
              <td>
                <SignedMoney amount={total + discount + designCredit - tax} />
              </td>
            </tr>
          )}
          {discount > 0 && (
            <tr className="items-table__sub">
              <td colSpan={2}>優惠折讓</td>
              {spacer}
              <td>
                <Money amount={-discount} />
              </td>
            </tr>
          )}
          {designCredit > 0 && (
            <tr className="items-table__sub">
              <td colSpan={2}>設計費折抵</td>
              {spacer}
              <td>
                <Money amount={-designCredit} />
              </td>
            </tr>
          )}
          {tax !== 0 && (
            <tr className="items-table__sub">
              <td colSpan={2}>營業稅 5%</td>
              {spacer}
              <td>
                <SignedMoney amount={tax} />
              </td>
            </tr>
          )}
          <tr>
            <td colSpan={2}>{totalLabel(total, change, tax !== 0)}</td>
            {spacer}
            <td>
              {change ? <Money amount={Math.abs(total)} /> : <SignedMoney amount={total} />}
            </td>
          </tr>
        </tfoot>
      </table>
    </>
  )
}

export default ItemsTable
