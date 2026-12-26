import type { LineItemView } from '../api/types.ts'
import { formatMoney, formatQuantity, unbrokenMoney } from '../lib/format.ts'
import { type ItemsView, itemsViewLabels, totalLabel } from '../lib/itemSections.ts'
import Money from './Money.tsx'
import '../styles/items-table-space.css'
import '../styles/items-table.css'
import { listDetailText } from '../lib/tradeGroups.ts'

export function SignedMoney({ amount }: { amount: number }) {
  return amount < 0 ? <span className="money">減 {formatMoney(-amount)}</span> : <Money amount={amount} />
}

export function ItemsViewSwitch({ view, onChoose }: { view: ItemsView; onChoose: (view: ItemsView) => void }) {
  return (
    <div className="segmented items-table-view no-print" role="group" aria-label="明細排列方式">
      {(['trade', 'space'] as const).map((option) => (
        <button
          key={option}
          type="button"
          className={`segmented__option${view === option ? ' segmented__option--active' : ''}`}
          aria-pressed={view === option}
          onClick={() => onChoose(option)}
        >
          {itemsViewLabels[option]}
        </button>
      ))}
    </div>
  )
}

export function ItemsHead({ spaceColumn }: { spaceColumn: boolean }) {
  return (
    <thead>
      <tr>
        <th>項目</th>
        {spaceColumn && <th className="items-table__print-space">空間</th>}
        <th>數量</th>
        <th>小計</th>
      </tr>
    </thead>
  )
}

type ItemRowProps = { item: LineItemView; showTrade: boolean; spaceColumn: boolean; folded?: boolean }

export function ItemRow({ item, showTrade, spaceColumn, folded = false }: ItemRowProps) {
  return (
    <tr className={folded ? 'items-table__folded' : undefined}>
      <td>
        {item.quantityMilli < 0 && <span className="badge badge--warning items-table__deduction">減項</span>}
        {showTrade && <span className="muted">{item.trade}</span>} {item.name}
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
  )
}

export type ItemsTotals = { total: number; discount?: number; designCredit?: number; tax?: number; change?: boolean }

export function ItemsFoot({ total, discount = 0, designCredit = 0, tax = 0, change = false, spaceColumn }: ItemsTotals & { spaceColumn: boolean }) {
  const spacer = spaceColumn && <td className="items-table__print-space" />
  return (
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
  )
}
