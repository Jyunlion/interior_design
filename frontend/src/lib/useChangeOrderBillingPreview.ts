import { useEffect, useState } from 'react'
import type { ChangeOrderBilling } from '../api/types.ts'
import { changeOrderBillingText } from './changeOrderBilling.ts'
import { quotesApi } from '../api/quotes.ts'

const previewDelayMs = 400

type Preview = { caseId: number; amount: number; billing: ChangeOrderBilling | undefined }

export function useChangeOrderBillingPreview(caseId: number, changeOrderId: number | null, amount: number, title: string, enabled: boolean): string {
  const [preview, setPreview] = useState<Preview | null>(null)
  const active = enabled && caseId > 0 && amount !== 0
  const key = `${caseId}:${changeOrderId ?? ''}:${amount}:${title.trim()}`

  useEffect(() => {
    if (!active) {
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      quotesApi
        .previewChangeOrderBilling(caseId, amount, title.trim(), changeOrderId)
        .then((result) => {
          if (!cancelled) {
            setPreview({ caseId, amount, billing: result.billing ?? undefined })
          }
        })
        .catch(() => undefined)
    }, previewDelayMs)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [active, key, caseId, changeOrderId, amount, title])

  if (!active || !preview || preview.caseId !== caseId || Math.sign(preview.amount) !== Math.sign(amount)) {
    return ''
  }
  return changeOrderBillingText(preview.amount, 'draft', preview.billing)
}
