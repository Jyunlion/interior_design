import { Link } from 'react-router'
import type { LaborReceiptMark } from '../../api/types.ts'
import { laborReceiptPath, laborReceiptsOf, newLaborReceiptPath } from '../../lib/laborReceipts.ts'

type Props = { payee: string; paid: { expenseId: number; paidOn: string; amount: number; laborReceipt?: LaborReceiptMark }[]; from: string }

function LaborReceiptLinks({ payee, paid, from }: Props) {
  const { made, missing } = laborReceiptsOf(paid)
  return (
    <>
      {made.map(({ id, returned }) => (
        <Link key={id} className="button button--quiet button--small" to={laborReceiptPath(id)} state={{ from }} aria-label={`勞務報酬單${returned ? '已簽回' : '還沒簽回'}：${payee}`}>
          {returned ? '✓ 勞報單已簽回' : '勞報單還沒簽回'}
        </Link>
      ))}
      {missing.map(({ expenseId, count }) => (
        <Link key={expenseId} className="button button--secondary button--small" to={newLaborReceiptPath(expenseId)} state={{ from }} aria-label={`開勞務報酬單：${payee}`}>
          {made.length > 0 ? `另外 ${count} 筆開勞報單` : '開勞務報酬單'}
        </Link>
      ))}
    </>
  )
}

export default LaborReceiptLinks
