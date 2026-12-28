import { useEffect, useState } from 'react'
import type { CatalogPriceAdjustResult, CatalogPriceChange } from '../api/types.ts'
import { defaultPriceAdjustSettings, parseRule, type PriceAdjustSettings, type PriceChange } from '../lib/priceAdjust.ts'
import { useLatestRequest } from '../lib/useLatestRequest.ts'
import ErrorText from './ErrorText.tsx'
import { PriceAdjustForm, PriceAdjustPreview } from './PriceAdjustForm.tsx'
import { catalogApi } from '../api/catalog.ts'
import { errorMessage } from '../api/request.ts'

type Props = {
  onAdjusted: (message: string, changes: CatalogPriceChange[]) => void
}

function previewChanges(result: CatalogPriceAdjustResult): PriceChange[] {
  return result.changes.map((change) => ({
    key: String(change.id),
    label: [change.name, change.trade, change.brandModel].filter(Boolean).join('，'),
    oldPrice: change.oldPrice,
    newPrice: change.newPrice,
    oldCost: change.oldCost,
    newCost: change.newCost,
    clamped: change.clamped,
  }))
}

function adjustedMessage(result: CatalogPriceAdjustResult): string {
  const clamped = result.clamped > 0 ? `，其中 ${result.clamped} 項變成 0 元，記得檢查` : ''
  const what = result.changes.some((change) => change.newPrice !== change.oldPrice) ? '單價' : '成本'
  return `已調整 ${result.changes.length} 項${what}${clamped}。`
}

function CatalogPriceAdjust({ onAdjusted }: Props) {
  const [open, setOpen] = useState(false)
  const [settings, setSettings] = useState<PriceAdjustSettings>(defaultPriceAdjustSettings)
  const [preview, setPreview] = useState<{ key: string; result: CatalogPriceAdjustResult } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const startRequest = useLatestRequest()
  const { rule, problem } = parseRule(settings)
  const request = { trades: settings.trades, mode: settings.mode, value: rule?.value ?? 0, includeCost: settings.includeCost, keepPrice: settings.includeCost && settings.keepPrice === true }
  const requestKey = JSON.stringify(request)

  useEffect(() => {
    if (!open) {
      return
    }
    const timer = setTimeout(() => {
      const isLatest = startRequest()
      catalogApi
        .previewCatalogPriceAdjust(JSON.parse(requestKey))
        .then((result) => {
          if (isLatest()) {
            setPreview({ key: requestKey, result })
            setError('')
          }
        })
        .catch((failure) => isLatest() && setError(errorMessage(failure)))
    }, 250)
    return () => clearTimeout(timer)
  }, [open, requestKey, startRequest])

  function close() {
    setOpen(false)
    setSettings(defaultPriceAdjustSettings)
    setPreview(null)
    setError('')
  }

  async function confirm() {
    if (!rule || busy) {
      return
    }
    setBusy(true)
    try {
      const result = await catalogApi.adjustCatalogPrices(request)
      close()
      onAdjusted(adjustedMessage(result), result.changes)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button type="button" className="button button--secondary button--block" onClick={() => setOpen(true)}>
        批次調價
      </button>
    )
  }

  const current = preview?.key === requestKey ? preview.result : null
  const changes = current && rule ? previewChanges(current) : []
  return (
    <section className="card stack" aria-label="批次調價">
      <h2 className="section-title">批次調價</h2>
      <p className="hint">已送出或已確認的報價、已簽的變更單都不會變。</p>
      <PriceAdjustForm trades={preview?.result.trades ?? []} settings={settings} problem={problem} costOnly onChange={setSettings} />
      {rule && current && <PriceAdjustPreview changes={changes} />}
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={close}>
          取消
        </button>
        <button type="button" className="button button--primary" disabled={!rule || changes.length === 0 || busy} onClick={() => void confirm()}>
          {changes.length > 0 ? `確定調整 ${changes.length} 項` : '確定調整'}
        </button>
      </div>
    </section>
  )
}

export default CatalogPriceAdjust
