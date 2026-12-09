import type { LineItemView } from '../api/types.ts'
import { formatMoney, formatQuantity } from '../lib/format.ts'
import Money from './Money.tsx'

function ItemsTable({ items, total }: { items: LineItemView[]; total: number }) {
  return (
    <table className="items-table">
      <thead>
        <tr>
          <th>項目</th>
          <th>數量</th>
          <th>小計</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item, index) => (
          <tr key={index}>
            <td>
              <span className="muted">{item.trade}</span> {item.name}
              {item.brandModel && <div className="muted">{item.brandModel}</div>}
              {item.note && <div className="muted">{item.note}</div>}
            </td>
            <td>
              {formatQuantity(item.quantityMilli)} {item.unit} × {formatMoney(item.unitPrice)}
            </td>
            <td>
              <Money amount={item.amount} />
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={2}>合計</td>
          <td>
            <Money amount={total} />
          </td>
        </tr>
      </tfoot>
    </table>
  )
}

export default ItemsTable
