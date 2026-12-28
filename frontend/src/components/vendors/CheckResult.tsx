import { useState } from 'react'
import type { VendorStatement } from '../../api/types.ts'
import { formatAmount, formatMoney } from '../../lib/format.ts'
import { copyText } from '../../lib/share.ts'
import { type CheckMath, vendorQuestion } from '../../lib/vendorCheck.ts'
import LineShareLink from '../LineShareLink.tsx'
import Money from '../Money.tsx'

const signed = (amount: number) => `${amount > 0 ? '＋' : ''}${formatAmount(amount)}`

function whereTheRestIs({ unexplained }: CheckMath, left: number): string {
  if (unexplained < 0) {
    return '勾起來的比帳單多，看有沒有勾到帳單沒列的。'
  }
  return left > 0 ? `還有 ${left} 筆沒勾，先看是不是漏勾。` : '每一筆都勾了，帳單上應該有這裡沒有的。'
}

function CheckResult({ statement, math }: { statement: VendorStatement; math: CheckMath }) {
  const [copied, setCopied] = useState('')
  const { sum, gap, differences, unexplained, matches, payable } = math
  const { total, vendor, lines } = statement
  const message = vendorQuestion(statement)
  const left = lines.filter(({ ticked, paidOn }) => !ticked && !paidOn).length
  return (
    <section className="vendor-result" id="vendor-result" tabIndex={-1} aria-label="對帳結果">
      <h2>{matches ? '對起來了' : '差在哪裡'}</h2>
      <dl className="vendor-result__sums" data-matches={matches || undefined}>
        <div>
          <dt>帳單合計</dt>
          <dd>{total === null ? <span className="muted">還沒填</span> : <Money amount={total} />}</dd>
        </div>
        <div>
          <dt>勾了 {payable.length} 筆</dt>
          <dd>
            <Money amount={sum} />
          </dd>
        </div>
        {gap !== null && !matches && (
          <div className="vendor-result__gap">
            <dt>{gap > 0 ? '帳單多' : gap < 0 ? '帳單少' : '差'}</dt>
            <dd>
              <Money amount={Math.abs(gap)} />
            </dd>
          </div>
        )}
      </dl>
      {gap !== null && gap !== 0 && (
        <>
          <ul className="vendor-result__why">
            {differences.map(({ key, by, short }) => (
              <li key={key}>
                <span>{short}</span>
                <span className="money">{signed(by)}</span>
              </li>
            ))}
            {unexplained !== 0 && (
              <li>
                <span>
                  還沒找到原因
                  <span className="hint">{whereTheRestIs(math, left)}</span>
                </span>
                <span className="money">{signed(unexplained)}</span>
              </li>
            )}
          </ul>
          <details className="vendor-result__message" open={unexplained === 0 || undefined}>
            <summary>問{vendor}的訊息</summary>
            <p className="pre-wrap">{message}</p>
          </details>
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary" onClick={async () => setCopied((await copyText(message)) ? message : '')}>
              {copied === message ? '已複製' : '複製文字'}
            </button>
            <LineShareLink className={`button ${unexplained === 0 ? 'button--line' : 'button--secondary'}`} label={`LINE 問${vendor}：差 ${formatMoney(Math.abs(gap))}`} message={message}>
              {`LINE 問${vendor}`}
            </LineShareLink>
          </div>
          {unexplained === 0 && <p className="hint">廠商改好後，把上面的帳單合計改成新的金額，就能付款。</p>}
        </>
      )}
    </section>
  )
}

export default CheckResult
