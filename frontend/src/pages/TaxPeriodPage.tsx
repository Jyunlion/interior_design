import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, errorMessage, taxPeriodExportUrl } from '../api/client.ts'
import type { TaxPeriodReport } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { formatDate, todayInTaipei } from '../lib/format.ts'
import { defaultTaxPeriod, isTaxPeriod, taxPeriodLabel, taxPeriodOptions } from '../lib/taxPeriod.ts'

const numberFormat = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 })

function Amount({ value }: { value: number }) {
  return <span className="money">{numberFormat.format(value)}</span>
}

function shortDate(date: string): string {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`
}

function Totals({ report }: { report: TaxPeriodReport }) {
  const output = report.outputTotals
  return (
    <dl className="report-summary" aria-label="本期合計">
      <div>
        <dt>銷售額（未稅）</dt>
        <dd>
          <Money amount={output.net} />
        </dd>
      </div>
      <div>
        <dt>稅額 5%</dt>
        <dd>
          <Money amount={output.tax} />
        </dd>
      </div>
      <div className="report-summary__total">
        <dt>含稅合計</dt>
        <dd>
          <Money amount={output.amount} />
        </dd>
      </div>
      <div>
        <dt>已開發票收款</dt>
        <dd>{report.totals.count} 筆</dd>
      </div>
      {report.refundTotals.count > 0 && (
        <div>
          <dt>已扣銷貨退回及折讓</dt>
          <dd>
            <Money amount={-report.refundTotals.amount} />
          </dd>
        </div>
      )}
    </dl>
  )
}

function EstimatedTax({ report }: { report: TaxPeriodReport }) {
  const refundable = report.estimatedTax < 0
  return (
    <dl className="report-summary" aria-label="估計應納稅額">
      <div>
        <dt>銷項稅額</dt>
        <dd>
          <Money amount={report.outputTotals.tax} />
        </dd>
      </div>
      <div>
        <dt>進項稅額</dt>
        <dd>
          <Money amount={report.inputTotals.tax} />
        </dd>
      </div>
      <div className="report-summary__total">
        <dt>{refundable ? '估計留抵' : '估計應納'}</dt>
        <dd>
          <Money amount={Math.abs(report.estimatedTax)} />
        </dd>
      </div>
    </dl>
  )
}

function InputsTable({ report }: { report: TaxPeriodReport }) {
  if (report.inputs.length === 0) {
    return <p className="empty">這一期沒有填了進項發票號碼的支出。</p>
  }
  return (
    <div className="report-table-scroll">
      <table className="report-table">
        <thead>
          <tr>
            <th>支出日・案件・發票</th>
            <th className="num">含稅</th>
            <th className="num">未稅</th>
            <th className="num">稅額</th>
          </tr>
        </thead>
        <tbody>
          {report.inputs.map((input) => (
            <tr key={input.expenseId}>
              <td>
                {shortDate(input.spentOn)} {input.caseName}
                <span className="report-table__sub">
                  {input.payee}
                  {input.advance && '（代墊）'}
                </span>
                <span className="report-table__sub report-table__receipt">{input.invoiceNo}</span>
              </td>
              <td className="num">
                <Amount value={input.amount} />
              </td>
              <td className="num">
                <Amount value={input.net} />
              </td>
              <td className="num">
                <Amount value={input.tax} />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th>合計 {report.inputTotals.count} 筆</th>
            <td className="num">
              <Amount value={report.inputTotals.amount} />
            </td>
            <td className="num">
              <Amount value={report.inputTotals.net} />
            </td>
            <td className="num">
              <Amount value={report.inputTotals.tax} />
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

function InvoicedTable({ report }: { report: TaxPeriodReport }) {
  if (report.invoiced.length === 0) {
    return <p className="empty">這一期沒有填了發票號碼的收款。</p>
  }
  return (
    <div className="report-table-scroll">
      <table className="report-table">
        <thead>
          <tr>
            <th>收款日・案件・發票</th>
            <th className="num">含稅</th>
            <th className="num">未稅</th>
            <th className="num">稅額</th>
          </tr>
        </thead>
        <tbody>
          {report.invoiced.map((payment) => (
            <tr key={payment.paymentId}>
              <td>
                {shortDate(payment.paidOn)} {payment.caseName}
                <span className="report-table__sub">
                  {payment.name}
                  {payment.kind === 'advance' && '（代墊款）'}
                </span>
                <span className="report-table__sub report-table__receipt">{payment.receiptNo}</span>
              </td>
              <td className="num">
                <Amount value={payment.amount} />
              </td>
              <td className="num">
                <Amount value={payment.net} />
              </td>
              <td className="num">
                <Amount value={payment.tax} />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th>合計 {report.totals.count} 筆</th>
            <td className="num">
              <Amount value={report.totals.amount} />
            </td>
            <td className="num">
              <Amount value={report.totals.net} />
            </td>
            <td className="num">
              <Amount value={report.totals.tax} />
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

function RefundsTable({ report }: { report: TaxPeriodReport }) {
  return (
    <section className="report-section" aria-label="銷貨退回及折讓">
      <h2 className="section-title">
        銷貨退回及折讓 <span className="muted">退給業主的款項，已從銷項扣掉</span>
      </h2>
      <div className="report-table-scroll">
        <table className="report-table">
          <thead>
            <tr>
              <th>退款日・案件</th>
              <th className="num">含稅</th>
              <th className="num">未稅</th>
              <th className="num">稅額</th>
            </tr>
          </thead>
          <tbody>
            {report.refunds.map((refund) => (
              <tr key={refund.refundId}>
                <td>
                  {shortDate(refund.refundedOn)} {refund.caseName}
                  {refund.creditNoteNo ? (
                    <span className="report-table__sub">折讓證明單號 {refund.creditNoteNo}</span>
                  ) : (
                    <span className="report-table__sub">記得開立折讓證明單</span>
                  )}
                  {refund.originalInvoiceNo && <span className="report-table__sub">原發票 {refund.originalInvoiceNo}</span>}
                </td>
                <td className="num">
                  <Amount value={refund.amount} />
                </td>
                <td className="num">
                  <Amount value={refund.net} />
                </td>
                <td className="num">
                  <Amount value={refund.tax} />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>合計 {report.refundTotals.count} 筆</th>
              <td className="num">
                <Amount value={report.refundTotals.amount} />
              </td>
              <td className="num">
                <Amount value={report.refundTotals.net} />
              </td>
              <td className="num">
                <Amount value={report.refundTotals.tax} />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="hint">銷項淨額 = 已開發票收款 − 銷貨退回及折讓。</p>
    </section>
  )
}

function Uninvoiced({ report }: { report: TaxPeriodReport }) {
  return (
    <section className="report-section" aria-label="這一期還沒開發票">
      <h2 className="section-title">
        還沒開發票 <span className="muted">號碼空白、也沒標不用開</span>
      </h2>
      {report.uninvoicedCount === 0 ? (
        <p className="empty">這一期的收款都開好發票了。</p>
      ) : (
        <>
          <p>
            {report.uninvoicedCount} 筆，共 <Money amount={report.uninvoicedTotal} />，還沒算進上面的合計。
          </p>
          <Link className="button button--secondary" to="/money#uninvoiced">
            去填發票號碼
          </Link>
        </>
      )}
    </section>
  )
}

function ReportBody({ report }: { report: TaxPeriodReport }) {
  return (
    <article className="report">
      <header className="report__head">
        <h1 className="report__title">{taxPeriodLabel(report.period)} 營業稅期別</h1>
        <p className="muted">
          {formatDate(report.from)}–{formatDate(report.to)}，銷項依收款日、折讓依退款日、進項依支出日；未稅 = 含稅 ÷ 1.05 四捨五入到元，稅額 = 含稅 − 未稅
        </p>
      </header>
      <p className="notice notice--warning">僅供申報參考，以實際開立發票為準。</p>
      <Totals report={report} />
      <EstimatedTax report={report} />
      <section className="report-section" aria-label="已開發票收款">
        <h2 className="section-title">已開發票收款</h2>
        <InvoicedTable report={report} />
      </section>
      {report.refunds.length > 0 && <RefundsTable report={report} />}
      <section className="report-section" aria-label="進項發票">
        <h2 className="section-title">
          進項發票 <span className="muted">支出有填發票號碼的</span>
        </h2>
        <InputsTable report={report} />
        <p className="hint">估計應納 = 銷項稅額（已扣折讓）− 進項稅額；進項稅額比較多時是留抵。</p>
      </section>
      <a className="button button--secondary" href={taxPeriodExportUrl(report.period)} download>
        下載本期 CSV
      </a>
      <Uninvoiced report={report} />
    </article>
  )
}

function TaxPeriodPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const today = todayInTaipei()
  const requested = searchParams.get('period') ?? ''
  const period = isTaxPeriod(requested) ? requested : defaultTaxPeriod(today)
  const options = taxPeriodOptions(today)
  const [report, setReport] = useState<TaxPeriodReport | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api
      .taxPeriodReport(period)
      .then((loaded) => {
        if (active) {
          setReport(loaded)
          setError('')
        }
      })
      .catch((failure) => {
        if (active) {
          setReport(null)
          setError(errorMessage(failure))
        }
      })
    return () => {
      active = false
    }
  }, [period])

  const shown = report && report.period === period ? report : null

  return (
    <main className="page report-page">
      <PageHeader title="營業稅期別" backTo="/money" />
      <ErrorText message={error} />
      {shown && !shown.issuesInvoices ? (
        <p className="empty">
          到<Link to="/studio">工作室資料</Link>勾選「我會開立發票」後，才會整理營業稅期別。
        </p>
      ) : (
        <>
          <label className="field no-print">
            <span>申報期別</span>
            <select className="input" value={period} onChange={(e) => setSearchParams({ period: e.target.value }, { replace: true })}>
              {!options.some((option) => option.period === period) && <option value={period}>{taxPeriodLabel(period)}</option>}
              {options.map((option) => (
                <option key={option.period} value={option.period}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {shown && <ReportBody report={shown} />}
        </>
      )}
    </main>
  )
}

export default TaxPeriodPage
