import { useState } from 'react'
import { copyText } from '../lib/share.ts'

function CopyInvoiceDetails({ text, payment }: { text: string; payment: string }) {
  const [result, setResult] = useState<'' | 'copied' | 'failed'>('')
  const action = result === 'copied' ? '已複製' : '複製開票資料'
  return (
    <>
      <button type="button" className="button button--quiet button--small" aria-label={`${action}：${payment}`} onClick={async () => setResult((await copyText(text)) ? 'copied' : 'failed')}>
        {action}
      </button>
      {result === 'failed' && (
        <p className="hint invoice-copy" role="status">
          {`無法自動複製，請長按選取：\n${text}`}
        </p>
      )}
    </>
  )
}

export default CopyInvoiceDetails
