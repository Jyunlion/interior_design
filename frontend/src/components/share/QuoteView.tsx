import { api } from '../../api/client.ts'
import type { ShareView } from '../../api/types.ts'
import ItemsTable from '../ItemsTable.tsx'
import QuoteTerms from '../QuoteTerms.tsx'
import StatusBadge from '../StatusBadge.tsx'
import { formatDate, formatDateTime } from '../../lib/format.ts'
import ConfirmForm from './ConfirmForm.tsx'
import type { UpdateProps } from './updateProps.ts'

function QuoteView({ token, view, onUpdated }: UpdateProps & { view: ShareView }) {
  const quote = view.quote!
  return (
    <section className="stack">
      <p className="row">
        <span>
          第 {quote.version} 版・報價日期 {formatDate(quote.sentAt ?? quote.createdAt)}
        </span>
        <StatusBadge status={quote.status} />
      </p>
      <ItemsTable items={quote.items} total={quote.total} discount={quote.discount} />
      {quote.terms && <QuoteTerms terms={quote.terms} />}
      {quote.status === 'sent' && (
        <ConfirmForm
          label="我確認這份報價"
          hint="確認後報價會鎖定，之後若有追加減會另開變更單請您同意。"
          onConfirm={(name) => api.confirmShare(token, name)}
          onUpdated={onUpdated}
        />
      )}
      {quote.status === 'confirmed' && (
        <p className="notice">
          {quote.confirmedBy} 已於 {formatDateTime(quote.confirmedAt)} 確認
        </p>
      )}
    </section>
  )
}

export default QuoteView
