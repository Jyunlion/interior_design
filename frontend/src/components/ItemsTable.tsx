import type { LineItemView } from '../api/types.ts'
import { formatMoney, formatQuantity, unbrokenMoney } from '../lib/format.ts'
import { groupByTrade, sectionNumber, tradeHeading } from '../lib/items.ts'
import Money from './Money.tsx'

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

type ItemsTableProps = { items: LineItemView[]; total: number; discount?: number; designCredit?: number; tax?: number; change?: boolean }

function ItemsTable({ items, total, discount = 0, designCredit = 0, tax = 0, change = false }: ItemsTableProps) {
  const groups = groupByTrade(items)
  const grouped = groups.length > 1
  return (
    <table className="items-table">
      <thead>
        <tr>
          <th>項目</th>
          <th>數量</th>
          <th>小計</th>
        </tr>
      </thead>
      {groups.map((group, groupIndex) => (
        <tbody key={group.trade}>
          {grouped && (
            <tr className="items-table__group">
              <th colSpan={2} scope="rowgroup">
                {sectionNumber(groupIndex)}、{tradeHeading(group.trade)}
              </th>
              <td>
                <SignedMoney amount={group.subtotal} />
              </td>
            </tr>
          )}
          {group.items.map((item, index) => (
            <tr key={index}>
              <td>
                {item.quantityMilli < 0 && <span className="badge badge--warning items-table__deduction">減項</span>}
                {!grouped && <span className="muted">{item.trade}</span>} {item.name}
                {item.brandModel && <div className="muted">{item.brandModel}</div>}
                {item.note && <div className="muted">{item.note}</div>}
              </td>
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
            <td>
              <SignedMoney amount={total + discount + designCredit - tax} />
            </td>
          </tr>
        )}
        {discount > 0 && (
          <tr className="items-table__sub">
            <td colSpan={2}>優惠折讓</td>
            <td>
              <Money amount={-discount} />
            </td>
          </tr>
        )}
        {designCredit > 0 && (
          <tr className="items-table__sub">
            <td colSpan={2}>設計費折抵</td>
            <td>
              <Money amount={-designCredit} />
            </td>
          </tr>
        )}
        {tax !== 0 && (
          <tr className="items-table__sub">
            <td colSpan={2}>營業稅 5%</td>
            <td>
              <SignedMoney amount={tax} />
            </td>
          </tr>
        )}
        <tr>
          <td colSpan={2}>{totalLabel(total, change, tax !== 0)}</td>
          <td>
            {change ? <Money amount={Math.abs(total)} /> : <SignedMoney amount={total} />}
          </td>
        </tr>
      </tfoot>
    </table>
  )
}

export default ItemsTable
