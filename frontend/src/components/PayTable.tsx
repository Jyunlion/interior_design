import { formatMoney } from '../lib/format.ts'
import type { PayRow, PayTable as Table } from '../lib/payTable.ts'
import '../styles/pay-table.css'

const columns = ['金額', '已記帳', '已付', '還沒付']
const longAmount = 1_000_000

function plainAmount(amount: number): string {
  return formatMoney(amount).replace('NT$ ', '')
}

function Row({ row, total = false }: { row: PayRow; total?: boolean }) {
  return (
    <tr className={total ? 'pay-table__total' : undefined}>
      <th scope="row">{row.label}</th>
      <td data-label={columns[0]}>{plainAmount(row.amount)}</td>
      <td data-label={columns[1]}>{plainAmount(row.recorded)}</td>
      <td data-label={columns[2]}>{plainAmount(row.paid)}</td>
      <td data-label={columns[3]} className={row.owed > 0 ? 'pay-table__owed' : undefined}>{plainAmount(row.owed)}</td>
    </tr>
  )
}

function PayTable({ table }: { table: Table }) {
  const long = (table.total ?? table.rows[0]).amount >= longAmount
  return (
    <div className="pay-table-frame">
      <table className={`pay-table${long ? ' pay-table--long' : ''}`}>
        <caption>工錢（NT$）</caption>
        <thead>
          <tr>
            <td />
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <Row key={row.label} row={row} />
          ))}
        </tbody>
        {table.total && (
          <tfoot>
            <Row row={table.total} total />
          </tfoot>
        )}
      </table>
    </div>
  )
}

export default PayTable
