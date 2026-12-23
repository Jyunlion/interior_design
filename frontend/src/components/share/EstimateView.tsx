import { Link } from 'react-router'
import type { ShareEstimate } from '../../api/types.ts'
import { formatDate } from '../../lib/format.ts'
import EstimateSheet from '../EstimateSheet.tsx'

function EstimateView({ estimate }: { estimate: ShareEstimate }) {
  const { version, sentAt, latestVersion, latestToken, quoteSent } = estimate
  return (
    <section className="stack">
      <p>
        第 {version} 版・{formatDate(sentAt)}
      </p>
      {latestVersion > version && (
        <div className="notice notice--warning stack">
          <p>這是舊版，設計師已傳第 {latestVersion} 版概算，請看新版。</p>
          {latestToken && (
            <Link className="button button--primary button--block no-print" to={`/s/${latestToken}`}>
              看第 {latestVersion} 版
            </Link>
          )}
        </div>
      )}
      {quoteSent && <p className="notice">設計師已經傳了正式報價單，金額請以報價單為準。</p>}
      <EstimateSheet estimate={estimate} />
      <p className="muted">不用簽名。有想調整的地方，直接在 LINE 告訴設計師。</p>
    </section>
  )
}

export default EstimateView
