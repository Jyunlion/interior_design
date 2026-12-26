import { useState } from 'react'
import { Link } from 'react-router'
import { laborReceiptsApi } from '../../api/laborReceipts.ts'
import { errorMessage } from '../../api/request.ts'
import type { PayeeAnnualRow } from '../../api/types.ts'
import { formatNearDate } from '../../lib/format.ts'
import { laborReceiptPath, laborReceiptsOf, newLaborReceiptPath, type MadeReceipt } from '../../lib/laborReceipts.ts'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import MoreRows from '../MoreRows.tsx'
import '../../styles/labor-receipts-list.css'

type Props = { row: PayeeAnnualRow; from: string; onChanged: () => void }

const missingShown = 3

const paidThatDay = (paidOn: string, count: number) => `${formatNearDate(paidOn)} 付款${count > 1 ? `・${count} 筆` : ''}`

function PayeeReceipts({ row, from, onChanged }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [everyRow, setEveryRow] = useState(false)
  const { made, missing } = laborReceiptsOf(row.expenses)
  if (made.length + missing.length === 0) {
    return null
  }

  async function mark({ id, returned }: MadeReceipt) {
    setBusy(true)
    setError('')
    try {
      await (returned ? laborReceiptsApi.markWaiting(id) : laborReceiptsApi.markReturned(id))
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const shown = everyRow ? missing : missing.slice(0, missingShown)
  return (
    <section className="labor-list no-print" aria-label={`${row.name} 的勞務報酬單`}>
      <h3>勞務報酬單</h3>
      <ErrorText message={error} />
      <ul>
        {made.map((receipt) => {
          const { id, returned, paidOn, total, count } = receipt
          const when = paidThatDay(paidOn, count)
          return (
            <li key={id} data-returned={returned ? '' : undefined}>
              <Link to={laborReceiptPath(id)} state={{ from }} aria-label={`看勞務報酬單：${when}`}>
                <span>
                  {when}　<Money amount={total} />
                </span>
                <span className="labor-list__state">{returned ? '✓ 已簽回' : '還沒簽回'}</span>
              </Link>
              <button type="button" className={`button ${returned ? 'button--quiet' : 'button--secondary'} button--small`} aria-label={`${returned ? '復原簽回' : '簽回了'}：${when}`} disabled={busy} onClick={() => void mark(receipt)}>
                {returned ? '復原' : '簽回了'}
              </button>
            </li>
          )
        })}
        {shown.map(({ expenseId, paidOn, total, count }) => (
          <li key={expenseId}>
            <span className="labor-list__open">
              <span>
                {paidThatDay(paidOn, count)}　<Money amount={total} />
              </span>
              <span className="labor-list__state">還沒開單</span>
            </span>
            <Link className="button button--secondary button--small" to={newLaborReceiptPath(expenseId)} state={{ from }} aria-label={`開勞務報酬單：${paidThatDay(paidOn, count)}`}>
              開單
            </Link>
          </li>
        ))}
        <MoreRows hidden={missing.length - Math.min(missing.length, missingShown)} open={everyRow} unit="次付款" onToggle={() => setEveryRow(!everyRow)} />
      </ul>
    </section>
  )
}

export default PayeeReceipts
