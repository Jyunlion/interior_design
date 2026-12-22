import type { DesignAgreement } from '../api/types.ts'
import { revisionText } from '../lib/designAgreements.ts'
import { unbrokenMoney, formatQuantity, wholeAmounts } from '../lib/format.ts'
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
      {agreement.credit > 0 && (
        <section className="card stack" aria-labelledby="design-credit-title">
          <h2 id="design-credit-title">之後簽工程約，設計費可折抵</h2>
          <p className="agreement-credit">
            <strong>
              <Money amount={agreement.credit} />
            </strong>
            {agreement.creditMode === 'percent' && <span className="muted">設計費{agreement.tax > 0 ? '（未稅）' : ''}的 {agreement.creditPercent}%</span>}
          </p>
          <ul className="agreement-credit__terms">
            <li>工程報價會直接少這筆錢，整個案子只折抵一次。</li>
            {agreement.tax > 0 && <li>在加營業稅之前扣，所以 {agreement.taxRate}% 營業稅也會一起變少。</li>}
            <li>設計費 {unbrokenMoney(agreement.total)} 仍照下面各期付清。</li>
            <li>工程報價比折抵少時，最多折到 0，剩下的不退現金。</li>
          </ul>
        </section>
      )}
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
              <span>{wholeAmounts(revisionText(agreement))}</span>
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
