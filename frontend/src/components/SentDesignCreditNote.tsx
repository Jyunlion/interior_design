import type { Quote } from '../api/types.ts'
import { agreedDesignCredit } from '../lib/designCredit.ts'
import { unbrokenMoney } from '../lib/format.ts'

function SentDesignCreditNote({ quote, busy, onRevise }: { quote: Quote; busy: boolean; onRevise: () => void }) {
  const agreed = agreedDesignCredit(quote)
  if (quote.designCreditOutdated) {
    return (
      <div className="notice notice--action notice--warning" role="status">
        <span>
          業主簽了新版設計委託單，{agreed > 0 ? `折抵改為 ${unbrokenMoney(agreed)}` : '已沒有折抵'}，和這份報價不同，業主現在不能簽。
        </span>
        <button type="button" className="button button--primary button--small" disabled={busy} aria-busy={busy} onClick={onRevise}>
          {busy ? '處理中…' : `改成第 ${quote.version + 1} 版`}
        </button>
      </div>
    )
  }
  if (quote.designCreditApplied || agreed === 0) {
    return null
  }
  return (
    <p className="notice">
      委託單約定可折抵設計費 {unbrokenMoney(agreed)}，這版沒有折抵。要折抵請{quote.status === 'confirmed' ? '建立新版報價' : `改成第 ${quote.version + 1} 版`}。
    </p>
  )
}

export default SentDesignCreditNote
