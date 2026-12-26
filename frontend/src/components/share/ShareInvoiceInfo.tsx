import { useState, type FormEvent } from 'react'
import type { InvoiceInfoInput, ShareView } from '../../api/types.ts'
import { emptyInvoiceInfo, invoiceInfoError, invoiceInfoSummary, normalizeInvoiceInfo } from '../../lib/invoiceInfo.ts'
import ErrorText from '../ErrorText.tsx'
import InvoiceInfoFields from '../InvoiceInfoFields.tsx'
import ShareFold from './ShareFold.tsx'
import { shareApi } from '../../api/share.ts'
import { errorMessage } from '../../api/request.ts'

type Props = { token: string; info: InvoiceInfoInput | null; clientName: string; onUpdated: (view: ShareView) => void }

function ShareInvoiceInfo({ token, info, clientName, onUpdated }: Props) {
  const [form, setForm] = useState<InvoiceInfoInput>(info ?? { ...emptyInvoiceInfo, buyerType: 'personal' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const problem = invoiceInfoError(form)
    if (problem) {
      setError(problem)
      return
    }
    setBusy(true)
    setError('')
    try {
      onUpdated(await shareApi.submitInvoiceInfo(token, normalizeInvoiceInfo(form)))
      setSaved(true)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ShareFold id="invoice-info-title" title="發票資訊" meta={info ? invoiceInfoSummary(info, clientName) : '還沒填'} defaultOpen={!info} className="no-print">
      <form className="stack" aria-label="發票資訊" onSubmit={handleSubmit}>
        <p className="hint">{info ? '設計師會照這份資料開發票，要修改請直接改後送出。' : '要開發票給誰？填一次，之後每期都用這份。'}</p>
        <InvoiceInfoFields
          value={form}
          types={['personal', 'company']}
          personPlaceholder={clientName}
          onChange={(next) => {
            setForm(next)
            setSaved(false)
            setError('')
          }}
        />
        <ErrorText message={error} />
        {saved && (
          <p className="notice" role="status">
            已收到發票資訊，謝謝您。
          </p>
        )}
        <button type="submit" className="button button--secondary" disabled={busy}>
          {info ? '更新發票資訊' : '送出發票資訊'}
        </button>
      </form>
    </ShareFold>
  )
}

export default ShareInvoiceInfo
