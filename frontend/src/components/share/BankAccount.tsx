import { useState } from 'react'
import type { Studio } from '../../api/types.ts'
import { telHref } from '../../lib/contactLinks.ts'
import { copyText, lineShareUrl } from '../../lib/share.ts'

const lineHint = '匯款後麻煩在 LINE 告訴設計師帳號末五碼，方便對帳。'
const askForAccount = '您好，我要付款，麻煩把匯款帳號傳給我，謝謝。'

function MissingAccount({ phone }: { phone?: string }) {
  return (
    <section className="card stack no-print" aria-label="匯款帳號">
      <p>這裡還沒有匯款帳號，請以設計師在 LINE 提供的帳號為準。</p>
      <a className="button button--secondary button--block" href={lineShareUrl(askForAccount)} target="_blank" rel="noreferrer">
        用 LINE 請設計師給帳號
      </a>
      {phone && (
        <a className="button button--secondary button--block" href={telHref(phone)}>
          打電話 {phone}
        </a>
      )}
    </section>
  )
}

function BankAccount({ studio, hint = lineHint }: { studio?: Studio; hint?: string }) {
  const [copied, setCopied] = useState(false)
  if (!studio?.bankAccount) {
    return <MissingAccount phone={studio?.phone} />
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
