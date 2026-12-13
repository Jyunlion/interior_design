import { useState } from 'react'
import type { Studio } from '../api/types.ts'
import { copyText } from '../lib/share.ts'

const lineHint = '匯款後麻煩在 LINE 告訴設計師帳號末五碼，方便對帳。'

function BankAccount({ studio, hint = lineHint }: { studio?: Studio; hint?: string }) {
  const [copied, setCopied] = useState(false)
  if (!studio?.bankAccount) {
    return <p className="hint">匯款資訊請以設計師在 LINE 提供的帳號為準。</p>
  }
  return (
    <section className="card stack" aria-label="匯款帳號">
      <h2 className="section-title">匯款帳號</h2>
      {studio.bankName && <p>{studio.bankName}</p>}
      <p className="bank-account">{studio.bankAccount}</p>
      {studio.accountName && <p className="muted">戶名 {studio.accountName}</p>}
      <button type="button" className="button button--secondary button--small no-print" onClick={async () => setCopied(await copyText(studio.bankAccount))}>
        {copied ? '已複製帳號' : '複製帳號'}
      </button>
      {hint && <p className="hint">{hint}</p>}
    </section>
  )
}

export default BankAccount
