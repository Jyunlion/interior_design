import { useState } from 'react'
import { agreedPayMessage, payTermsOf, payTermsText, type SavedAgreedPay } from '../lib/crewPay.ts'
import { lineShareUrl, shareUrl } from '../lib/share.ts'
import ErrorText from './ErrorText.tsx'
import { casePageApi } from '../api/casePage.ts'
import { errorMessage } from '../api/request.ts'

type Props = {
  saved: SavedAgreedPay
  who: string
  onDone: () => void
}

function AgreedPayConfirm({ saved, who, onDone }: Props) {
  const [token, setToken] = useState(saved.shareToken)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const terms = payTermsOf(saved)

  async function attachLink() {
    setBusy(true)
    try {
      setToken((await casePageApi.crewAssignmentLink(saved.id)).token)
      setSent(false)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  if (!terms) {
    return null
  }
  const sendLabel = sent ? '再傳一次' : 'LINE 給師傅確認工錢'
  const message = agreedPayMessage(saved, terms, token ? shareUrl(token) : '')

  return (
    <div className="crew-row__pay stack" role="status" aria-label={`${who}的工錢已存`}>
      <p className="crew-status crew-status--confirmed">
        ✓ 工錢講好 {payTermsText(terms)}
        {token && '・已附師傅連結'}
        {sent && '・已開 LINE'}
      </p>
      <ErrorText message={error} />
      {!token && (
        <button type="button" className="button button--quiet button--small" disabled={busy} aria-label={`產生連結並附上：${who}`} onClick={attachLink}>
          產生連結並附上
        </button>
      )}
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onDone}>
          關閉
        </button>
        <a
          className={`button ${sent ? 'button--secondary' : 'button--line'}`}
          href={lineShareUrl(message)}
          target="_blank"
          rel="noreferrer"
          aria-label={`${sendLabel}：${who}`}
          onClick={() => setSent(true)}
        >
          {sendLabel}
        </a>
      </div>
    </div>
  )
}

export default AgreedPayConfirm
