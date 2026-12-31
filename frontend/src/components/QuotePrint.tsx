import type { LineItemView, Payments, Quote } from '../api/types.ts'
import { formatDateTime } from '../lib/format.ts'
import { usePrinting } from '../lib/usePrinting.ts'
import ItemsTable from './ItemsTable.tsx'
import Money from './Money.tsx'
import QuoteTerms from './QuoteTerms.tsx'
import SignatureImage from './SignatureImage.tsx'
import QuoteLeftOut from './share/QuoteLeftOut.tsx'
import '../styles/quote-print.css'

type Props = {
  quote: Quote
  caseName: string
  items: LineItemView[]
  amounts: { discount: number; designCredit: number; tax: number; total: number }
  exclusions: string[]
  terms: string
  milestones: Payments['milestones']
  signature: string
}

function statusLine({ status, confirmedBy, confirmedAt }: Quote): string {
  if (confirmedBy) {
    return `${confirmedBy} 於 ${formatDateTime(confirmedAt)} 確認`
  }
  return { draft: '草稿', sent: '等業主確認', superseded: '已有新版本', confirmed: '' }[status]
}

function QuotePrint({ quote, caseName, items, amounts, exclusions, terms, milestones, signature }: Props) {
  const printing = usePrinting()
  if (!printing) {
    return null
  }
  const splitsTotal = milestones.length > 0 && milestones.reduce((sum, { amount }) => sum + amount, 0) === amounts.total
  return (
    <article className="quote-print">
      <header>
        <h1>{caseName || '報價單'}</h1>
        <p>{[`第 ${quote.version} 版報價`, statusLine(quote)].filter(Boolean).join('・')}</p>
      </header>
      <ItemsTable items={items} {...amounts} />
      <QuoteLeftOut exclusions={exclusions} items={items} />
      {terms.trim() && <QuoteTerms terms={terms} />}
      {splitsTotal && (
        <section>
          <h2 className="section-title">付款分期</h2>
          <table className="items-table">
            <tbody>
              {milestones.map(({ id, name, amount }) => (
                <tr key={id}>
                  <td>{name}</td>
                  <td>
                    <Money amount={amount} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {signature && <SignatureImage src={signature} name={quote.confirmedBy} />}
    </article>
  )
}

export default QuotePrint
