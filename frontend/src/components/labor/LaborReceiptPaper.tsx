import type { LaborReceiptInput, Studio } from '../../api/types.ts'
import { amountInChinese } from '../../lib/chineseAmount.ts'
import { slashDate } from '../../lib/dateText.ts'
import { formatMoney } from '../../lib/format.ts'
import { netPaid } from '../../lib/laborReceipts.ts'
import FittedSheet from '../wall/FittedSheet.tsx'

type Props = { studio: Studio; paidOn: string; receipt: LaborReceiptInput; number?: number }

const idDigits = Array.from({ length: 10 }, (_, place) => place)

function Amount({ value }: { value: number | null }) {
  return <td>{value === null ? <span className="labor-blank" role="img" aria-label="空白手寫" /> : formatMoney(value)}</td>
}

function LaborReceiptPaper({ studio, paidOn, receipt, number }: Props) {
  const { name, lines, withholding, supplement } = receipt
  const total = lines.reduce((sum, { amount }) => sum + amount, 0)
  const contact = [studio.taxId && `統一編號 ${studio.taxId}`, studio.phone && `電話 ${studio.phone}`].filter(Boolean)
  return (
    <FittedSheet label="勞務報酬單" className="labor-sheet">
      <header className="labor-head">
        <h2>勞務報酬單</h2>
        <p>
          付款日期 <strong>{slashDate(paidOn)}</strong>
          {number && <span>編號 {number}</span>}
        </p>
      </header>
      <section className="labor-payer">
        <h3>付款人</h3>
        <div>
          <strong>{studio.name || <span className="labor-blank labor-blank--long" role="img" aria-label="空白手寫" />}</strong>
          {contact.length > 0 && <span>{contact.join('　')}</span>}
          {studio.address && <span>{studio.address}</span>}
        </div>
      </section>
      <table className="labor-lines">
        <thead>
          <tr>
            <th>案名／工作內容</th>
            <th>金額</th>
          </tr>
        </thead>
        <tbody>
          {lines.map(({ expenseId, work, amount }) => (
            <tr key={expenseId}>
              <td>{work}</td>
              <Amount value={amount} />
            </tr>
          ))}
        </tbody>
      </table>
      <table className="labor-sums">
        <tbody>
          <tr>
            <th>
              給付總額 <small>新臺幣{amountInChinese(total)}</small>
            </th>
            <Amount value={total} />
          </tr>
          <tr>
            <th>扣繳稅額</th>
            <Amount value={withholding} />
          </tr>
          <tr>
            <th>補充保險費</th>
            <Amount value={supplement} />
          </tr>
          <tr className="labor-sums__net">
            <th>實付金額</th>
            <Amount value={netPaid(total, withholding, supplement)} />
          </tr>
        </tbody>
      </table>
      <section className="labor-payee">
        <h3>領款人</h3>
        <dl>
          <div>
            <dt>姓名</dt>
            <dd>
              <strong>{name}</strong>
            </dd>
          </div>
          <div>
            <dt>身分證字號</dt>
            <dd>
              <span className="labor-id" role="img" aria-label="空白手寫">
                {idDigits.map((place) => (
                  <span key={place} />
                ))}
              </span>
            </dd>
          </div>
          <div>
            <dt>戶籍地址</dt>
            <dd className="labor-line">
              <span role="img" aria-label="空白手寫" />
            </dd>
          </div>
          <div>
            <dt>所得類別</dt>
            <dd className="labor-line">
              <span role="img" aria-label="空白手寫" />
            </dd>
          </div>
        </dl>
      </section>
      <section className="labor-sign">
        <p>上列款項已收到。</p>
        <div>
          <span>領款人簽名</span>
          <span>日期　　　　年　　　月　　　日</span>
        </div>
      </section>
      <footer className="labor-foot">工作室自製單據，不是政府表單。</footer>
    </FittedSheet>
  )
}

export default LaborReceiptPaper
