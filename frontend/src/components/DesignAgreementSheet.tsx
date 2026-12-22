import type { DesignAgreement } from '../api/types.ts'
import { revisionText } from '../lib/designAgreements.ts'
import { formatQuantity } from '../lib/format.ts'
import Money from './Money.tsx'
import QuoteTerms from './QuoteTerms.tsx'
import '../styles/design-agreement.css'

function DesignAgreementSheet({ agreement }: { agreement: DesignAgreement }) {
  const { deliverables, installments } = agreement
  return (
    <>
      <section className="card stack" aria-labelledby="design-fee-title">
        <h2 id="design-fee-title">設計費</h2>
        <dl className="agreement-fee">
          <div>
            <dt>
              {agreement.feeMode === 'area' ? (
                <>
                  {formatQuantity(agreement.areaMilli)} 坪 × 每坪 <Money amount={agreement.unitPrice} />
                </>
              ) : (
                '總價'
              )}
            </dt>
            <dd>
              <Money amount={agreement.fee} />
            </dd>
          </div>
          {agreement.tax > 0 && (
            <div>
              <dt>營業稅 {agreement.taxRate}%</dt>
              <dd>
                <Money amount={agreement.tax} />
              </dd>
            </div>
          )}
          <div className="agreement-fee__total">
            <dt>{agreement.tax > 0 ? '總計（含稅）' : '總計'}</dt>
            <dd>
              <Money amount={agreement.total} />
            </dd>
          </div>
        </dl>
      </section>
      <section className="stack" aria-labelledby="design-deliverables-title">
        <h2 id="design-deliverables-title">交付內容</h2>
        <ul className="group">
          {deliverables.map((line, index) => (
            <li key={`${line.name}-${index}`} className="group__link">
              <span className="group__main">{line.name}</span>
              <span className="group__aside">
                {line.count} {line.unit}
              </span>
            </li>
          ))}
          <li className="group__link">
            <span className="group__main">
              <span className="group__title">修改</span>
              <span>{revisionText(agreement)}</span>
            </span>
          </li>
          {agreement.expectedDays > 0 && (
            <li className="group__link">
              <span className="group__main">預計天數</span>
              <span className="group__aside">{agreement.expectedDays} 天</span>
            </li>
          )}
        </ul>
      </section>
      <section className="stack" aria-labelledby="design-installments-title">
        <h2 id="design-installments-title">付款方式</h2>
        <ol className="group">
          {installments.map((line, index) => (
            <li key={`${line.name}-${index}`} className="group__link">
              <span className="group__main">
                <span className="group__title">{line.name}</span>
                <span className="muted">{line.percent}%</span>
              </span>
              <span className="group__aside">
                <Money amount={line.amount} />
              </span>
            </li>
          ))}
        </ol>
      </section>
      {agreement.terms && <QuoteTerms terms={agreement.terms} />}
    </>
  )
}

export default DesignAgreementSheet
