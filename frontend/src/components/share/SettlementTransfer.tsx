import { useState } from 'react'
import type { SettlementTransfer as Transfer, ShareView } from '../../api/types.ts'
import { unbrokenMoney, wholeAmounts } from '../../lib/format.ts'
import { TransferForm } from './TransferReport.tsx'
import { transferReportedLabel, dismissedReportNotice } from '../../lib/paymentText.ts'

type Props = { token: string; transfer: Transfer; onUpdated: (view: ShareView) => void }

function SettlementTransfer({ token, transfer, onUpdated }: Props) {
  const [writing, setWriting] = useState(false)
  const open = transfer.lines.filter((line) => line.due > 0)
  if (open.length === 0) {
    return <p className="hint no-print">設計師開出尾款請款後，這裡就能按「我已匯款」通知設計師。</p>
  }
  if (writing) {
    return (
      <TransferForm
        token={token}
        limit={transfer.reportable}
        suggested={transfer.reportable}
        onCancel={() => setWriting(false)}
        onUpdated={(view) => {
          setWriting(false)
          onUpdated(view)
        }}
      />
    )
  }
  return (
    <section className="card stack no-print" aria-label="尾款匯款">
      <h2 className="section-title">已請款待付</h2>
      <dl className="statement__rows">
        {open.map((line, index) => (
          <div key={index} className="statement__row">
            <dt>
              <span>{line.name}</span>
            </dt>
            <dd>
              <span className="money">{unbrokenMoney(line.due)}</span>
            </dd>
          </div>
        ))}
      </dl>
      {transfer.reported > 0 && (
        <p className="notice" role="status">
          {transferReportedLabel}：您已回報匯款 {unbrokenMoney(transfer.reported)}
        </p>
      )}
      {transfer.dismissedReport && transfer.reported === 0 && (
        <p className="notice notice--warning" role="status">
          {wholeAmounts(dismissedReportNotice(transfer.dismissedReport))}
        </p>
      )}
      {transfer.reportable > 0 &&
        (transfer.reported === 0 ? (
          <button type="button" className="button button--primary" onClick={() => setWriting(true)}>
            {transfer.dismissedReport ? '重新回報（可附轉帳截圖）' : '我已匯款'}
          </button>
        ) : (
          <button type="button" className="button button--quiet" onClick={() => setWriting(true)}>
            還有另一筆匯款要回報
          </button>
        ))}
    </section>
  )
}

export default SettlementTransfer
