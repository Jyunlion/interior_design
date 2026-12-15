import { api, shareSignatureUrl } from '../../api/client.ts'
import type { Quote } from '../../api/types.ts'
import ItemsTable from '../ItemsTable.tsx'
import SignatureImage from '../SignatureImage.tsx'
import QuoteTerms from '../QuoteTerms.tsx'
import StatusBadge from '../StatusBadge.tsx'
import { formatDate, formatDateTime } from '../../lib/format.ts'
import { formatValidUntil } from '../../lib/quoteValidity.ts'
import ConfirmForm from './ConfirmForm.tsx'
import type { UpdateProps } from './updateProps.ts'

type QuoteViewProps = UpdateProps & {
  quote: Quote
  signatureSrc?: string
  readOnly?: boolean
}

function QuoteView({ token, quote, onUpdated, signatureSrc, readOnly = false }: QuoteViewProps) {
  return (
    <section className="stack">
      <p className="row">
        <span>
          第 {quote.version} 版・報價日期 {formatDate(quote.sentAt ?? quote.createdAt)}
        </span>
        <StatusBadge status={quote.status} />
      </p>
      {quote.status === 'sent' && quote.validUntil && (
        <p className={quote.expired ? 'notice notice--warning' : 'muted'}>
          報價有效至 {formatValidUntil(quote.validUntil)}
          {quote.expired && '，報價已過期，請聯絡設計師更新'}
        </p>
      )}
      <ItemsTable items={quote.items} total={quote.total} discount={quote.discount} />
      {quote.terms && <QuoteTerms terms={quote.terms} />}
      {quote.status === 'sent' && !quote.expired && !readOnly && (
        <ConfirmForm
          label="我確認這份報價"
          hint="確認後報價會鎖定，之後若有追加減會另開變更單請您同意。"
          requireSignature
          onConfirm={(name, signature) => api.confirmShare(token, name, { signature })}
          onUpdated={onUpdated}
        />
      )}
      {quote.status === 'confirmed' && (
        <>
          <p className="notice">
            {quote.confirmedBy} 已於 {formatDateTime(quote.confirmedAt)} 確認
          </p>
          {quote.signed && <SignatureImage src={signatureSrc ?? shareSignatureUrl(token)} name={quote.confirmedBy} />}
        </>
      )}
    </section>
  )
}

export default QuoteView
