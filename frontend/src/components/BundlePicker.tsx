import { useEffect, useState } from 'react'
import type { QuoteBundle, QuoteBundleItems } from '../api/types.ts'
import EmptySketch, { type SketchRow } from './EmptySketch.tsx'
import ErrorText from './ErrorText.tsx'
import Money from './Money.tsx'
import { catalogApi } from '../api/catalog.ts'
import { errorMessage } from '../api/request.ts'

type Props = {
  known: QuoteBundle[] | null
  onPick: (bundle: QuoteBundle, expanded: QuoteBundleItems) => void
  onClose: () => void
}

const sampleRows: SketchRow[] = [
  { name: '浴室翻新', detail: '拆除、防水、貼磚、衛浴安裝…', end: 'NT$ 128,000' },
  { name: '老屋換電線', detail: '配電箱、插座、開關…', end: 'NT$ 86,000' },
]

function BundlePicker({ known, onPick, onClose }: Props) {
  const [bundles, setBundles] = useState<QuoteBundle[] | null>(known)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (known) {
      return
    }
    catalogApi
      .listQuoteBundles()
      .then(setBundles)
      .catch((failure) => {
        setBundles([])
        setError(errorMessage(failure))
      })
  }, [known])

  async function pick(bundle: QuoteBundle) {
    setBusyId(bundle.id)
    try {
      onPick(bundle, await catalogApi.quoteBundleItems(bundle.id))
    } catch (failure) {
      setError(errorMessage(failure))
      setBusyId(null)
    }
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉套組" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label="加入套組">
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">加入套組</h2>
          <button type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        <p className="hint">同名同規格的項目用項目庫最新的單價。</p>
        <ErrorText message={error} />
        {bundles !== null && bundles.length === 0 && !error && (
          <EmptySketch title="還沒有套組，在報價的「⋯」存一組" rows={sampleRows} />
        )}
        {bundles && bundles.length > 0 && (
          <ul className="group">
            {bundles.map((bundle) => (
              <li key={bundle.id}>
                <button type="button" className="list__button" disabled={busyId !== null} onClick={() => pick(bundle)}>
                  <span className="group__main">
                    <span className="group__title">{bundle.name}</span>
                    <span className="muted">
                      {bundle.items.length} 項：{bundle.items.slice(0, 3).map((item) => item.name).join('、')}
                      {bundle.items.length > 3 ? '…' : ''}
                    </span>
                  </span>
                  <Money amount={bundle.total} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}

export default BundlePicker
