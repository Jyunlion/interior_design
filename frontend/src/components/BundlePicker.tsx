import { useEffect, useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { QuoteBundle, QuoteBundleItems } from '../api/types.ts'
import ErrorText from './ErrorText.tsx'
import Money from './Money.tsx'

type Props = {
  onPick: (bundle: QuoteBundle, expanded: QuoteBundleItems) => void
  onClose: () => void
}

function BundlePicker({ onPick, onClose }: Props) {
  const [bundles, setBundles] = useState<QuoteBundle[] | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .listQuoteBundles()
      .then(setBundles)
      .catch((failure) => {
        setBundles([])
        setError(errorMessage(failure))
      })
  }, [])

  async function pick(bundle: QuoteBundle) {
    setBusyId(bundle.id)
    try {
      onPick(bundle, await api.quoteBundleItems(bundle.id))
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
        <p className="hint">點一組就把整組項目加進來，加完再改數量。項目庫有同名同規格的項目時，單價用項目庫最新的。</p>
        <ErrorText message={error} />
        {bundles !== null && bundles.length === 0 && !error && (
          <p className="empty">還沒有套組。在報價裡選好常一起出現的項目，按「存成套組」就能下次一次加入。</p>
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
