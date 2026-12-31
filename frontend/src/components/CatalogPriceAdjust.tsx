import { useEffect, useState } from 'react'
import { catalogApi } from '../api/catalog.ts'
import { ApiError, errorMessage } from '../api/request.ts'
import type { CatalogAdjustment, CatalogPriceAdjustResult, CatalogPriceChange } from '../api/types.ts'
import { adjustEffect, adjustInput, adjustmentText, purposes, undoneText, type AdjustPurpose } from '../lib/catalogAdjust.ts'
import { formatDateTime } from '../lib/format.ts'
import { defaultPriceAdjustSettings, parseRule, type PriceAdjustSettings } from '../lib/priceAdjust.ts'
import { useLatestRequest } from '../lib/useLatestRequest.ts'
import CatalogAdjustPicker from './CatalogAdjustPicker.tsx'
import ErrorText from './ErrorText.tsx'
import { PriceAdjustForm } from './PriceAdjustForm.tsx'
import Segmented from './Segmented.tsx'
import '../styles/catalog-adjust.css'

type Props = { onAdjusted: (changes: CatalogPriceChange[]) => void }

const nothingLeft: ReadonlySet<number> = new Set()

const priceChoices = [
  { value: false, label: '售價先不動' },
  { value: true, label: '一起調，毛利不變' },
]

function CatalogPriceAdjust({ onAdjusted }: Props) {
  const [open, setOpen] = useState(false)
  const [purpose, setPurpose] = useState<AdjustPurpose | null>(null)
  const [keepMargin, setKeepMargin] = useState(false)
  const [settings, setSettings] = useState<PriceAdjustSettings>(defaultPriceAdjustSettings)
  const [left, setLeft] = useState(nothingLeft)
  const [preview, setPreview] = useState<{ key: string; result: CatalogPriceAdjustResult } | null>(null)
  const [last, setLast] = useState<CatalogAdjustment | null>(null)
  const [undone, setUndone] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const startRequest = useLatestRequest()
  const { rule, problem } = parseRule(settings)
  const requestKey = purpose ? JSON.stringify(adjustInput(purpose, settings.trades, rule, settings.mode, keepMargin)) : ''

  useEffect(() => {
    catalogApi.lastCatalogAdjustment().then((loaded) => setLast(loaded?.last ?? null), () => undefined)
  }, [])

  useEffect(() => {
    if (!open || !requestKey) {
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

  function start() {
    setOpen(true)
    setUndone('')
    setError('')
  }

  function close() {
    setOpen(false)
    setPurpose(null)
    setKeepMargin(false)
    setSettings(defaultPriceAdjustSettings)
    setLeft(nothingLeft)
    setPreview(null)
    setError('')
  }

  function choosePurpose(next: AdjustPurpose) {
    setPurpose(next)
    setKeepMargin(false)
    setLeft(nothingLeft)
  }

  function changeSettings(next: PriceAdjustSettings) {
    if (next.trades !== settings.trades) {
      setLeft(nothingLeft)
    }
    setSettings(next)
  }

  async function previewAgain() {
    const isLatest = startRequest()
    const result = await catalogApi.previewCatalogPriceAdjust(JSON.parse(requestKey)).catch(() => null)
    if (result && isLatest()) {
      setPreview({ key: requestKey, result })
    }
  }

  async function run(act: () => Promise<CatalogPriceChange[]>) {
    if (busy) {
      return
    }
    setBusy(true)
    try {
      const changes = await act()
      close()
      const { last: latest } = await catalogApi.lastCatalogAdjustment().catch(() => ({ last: null }))
      setLast(latest)
      onAdjusted(changes)
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'content_changed') {
        await previewAgain()
      }
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const current = preview?.key === requestKey ? preview.result : null
  const changes = current && rule ? current.changes : []
  const picked = changes.filter(({ id }) => !left.has(id))
  const effect = purpose && adjustEffect(purpose, picked)

  const confirm = () => run(async () => (purpose ? (await catalogApi.adjustCatalogPrices(adjustInput(purpose, settings.trades, rule, settings.mode, keepMargin, picked))).changes : []))

  const undo = ({ id }: CatalogAdjustment) =>
    run(async () => {
      const result = await catalogApi.undoCatalogAdjustment(id)
      setUndone(undoneText(result))
      return result.restored
    })

  if (!open) {
    return (
      <div className="stack">
        <button type="button" className="button button--secondary button--block" onClick={start}>
          批次調價
        </button>
        {undone && (
          <p className="notice" role="status">
            {undone}
          </p>
        )}
        {last && (
          <div className="notice notice--action" role="status">
            <span>
              {formatDateTime(last.adjustedAt)} {adjustmentText(last)}
            </span>
            <button type="button" className="button button--secondary button--small" aria-label="復原這次批次調價" disabled={busy} onClick={() => void undo(last)}>
              復原
            </button>
          </div>
        )}
        <ErrorText message={error} />
      </div>
    )
  }

  return (
    <section className="card stack" aria-label="批次調價">
      <h2 className="section-title">批次調價</h2>
      <p className="hint">已送出或已確認的報價、已簽的變更單都不會變。調完可以復原。</p>
      <div className="catalog-adjust__purpose">
        <Segmented label="這次要調什麼" choices={purposes} value={purpose} onChoose={choosePurpose} />
      </div>
      {purpose && (
        <>
          <PriceAdjustForm trades={preview?.result.trades ?? []} settings={settings} problem={problem} forLibrary onChange={changeSettings} />
          {purpose === 'cost' && <Segmented label="售價要不要跟著調" choices={priceChoices} value={keepMargin} onChoose={setKeepMargin} />}
          {effect && <p className={effect.warning ? 'notice notice--warning' : 'notice'}>{effect.text}</p>}
          {purpose === 'cost' && rule && current && current.noCost > 0 && <p className="hint">另外 {current.noCost} 項沒填成本，這次調不到。</p>}
          {rule && current && (changes.length > 0 ? <CatalogAdjustPicker changes={changes} left={left} onChange={setLeft} /> : <p role="status">沒有要調整的項目。</p>)}
        </>
      )}
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={close}>
          取消
        </button>
        <button type="button" className="button button--primary" disabled={picked.length === 0 || busy} onClick={() => void confirm()}>
          {!purpose ? '先選要調什麼' : picked.length > 0 ? `確定調整 ${picked.length} 項` : '確定調整'}
        </button>
      </div>
    </section>
  )
}

export default CatalogPriceAdjust
