import { useEffect, useState } from 'react'
import type { QuoteBundle } from '../api/types.ts'
import { formatMoney, formatQuantity } from '../lib/format.ts'
import EmptySketch, { type SketchRow } from './EmptySketch.tsx'
import ErrorText from './ErrorText.tsx'
import Money from './Money.tsx'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { useRowEditors } from '../lib/useRowEditors.ts'
import RowEditor from './RowEditor.tsx'
import { catalogApi } from '../api/catalog.ts'
import { errorMessage } from '../api/request.ts'

type BundleDetailProps = {
  bundle: QuoteBundle
  onRenamed: (bundle: QuoteBundle) => void
  onDeleted: (id: number) => void
}

function BundleDetail({ bundle, onRenamed, onDeleted }: BundleDetailProps) {
  const [name, setName] = useState(bundle.name)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [error, setError] = useState('')

  async function rename(to: string): Promise<boolean> {
    if (!to) {
      return false
    }
    try {
      onRenamed(await catalogApi.renameQuoteBundle(bundle.id, to))
      setError('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  const [opened] = useState(bundle.name)
  const { form, submit } = useKeepTyping({ value: name, saved: bundle.name, what: `套組「${bundle.name}」的名稱`, save: () => rename(name.trim()), undo: () => rename(opened) })

  async function remove() {
    try {
      await catalogApi.deleteQuoteBundle(bundle.id)
      onDeleted(bundle.id)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <div className="bundle-detail">
      <ol className="bundle-detail__items">
        {bundle.items.map((item, index) => (
          <li key={index}>
            <span>
              {item.trade && <span className="badge">{item.trade}</span>} {item.name}
              {item.brandModel && <span className="muted">，{item.brandModel}</span>}
            </span>
            <span className="muted">
              {formatQuantity(item.quantityMilli)} {item.unit} × {formatMoney(item.unitPrice)}
            </span>
          </li>
        ))}
      </ol>
      <form ref={form} className="bundle-detail__rename" onSubmit={submit}>
        <label className="field">
          <span>套組名稱</span>
          <input className="input" value={name} maxLength={30} onChange={(event) => setName(event.target.value)} />
        </label>
        <button type="submit" className="button button--secondary" disabled={!name.trim() || name.trim() === bundle.name}>
          改名
        </button>
      </form>
      <ErrorText message={error} />
      {confirmingDelete ? (
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" onClick={() => setConfirmingDelete(false)}>
            不刪了
          </button>
          <button type="button" className="button button--danger" onClick={remove}>
            確定刪除
          </button>
        </div>
      ) : (
        <button type="button" className="button button--danger-text button--block" onClick={() => setConfirmingDelete(true)}>
          刪除套組
        </button>
      )}
    </div>
  )
}

const sampleRows: SketchRow[] = [
  { name: '浴室翻新', detail: '拆除、防水、貼磚、衛浴安裝…', end: 'NT$ 128,000' },
  { name: '老屋換電線', detail: '配電箱、插座、開關…', end: 'NT$ 86,000' },
]

function QuoteBundleManager() {
  const [bundles, setBundles] = useState<QuoteBundle[]>([])
  const rows = useRowEditors()
  const [error, setError] = useState('')

  useEffect(() => {
    catalogApi
      .listQuoteBundles()
      .then(setBundles)
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  return (
    <details className="stack quote-bundles">
      <summary>報價套組（{bundles.length}）</summary>
      <ErrorText message={error} />
      {bundles.length === 0 ? (
        <EmptySketch title="還沒有套組，在報價的「⋯」存一組" rows={sampleRows} />
      ) : (
        <ul className="group">
          {bundles.map((bundle) => {
            const open = rows.isOpen(bundle.id)
            return (
              <li key={bundle.id}>
                <button type="button" className="list__button" aria-expanded={open} onClick={() => rows.toggle(bundle.id)}>
                  <span className="group__main">
                    <span className="group__title">{bundle.name}</span>
                    <span className="muted">{bundle.items.length} 項</span>
                  </span>
                  <Money amount={bundle.total} />
                </button>
                <RowEditor rows={rows} row={bundle.id}>
                  <BundleDetail
                    bundle={bundle}
                    onRenamed={(renamed) => setBundles((current) => current.map((one) => (one.id === renamed.id ? renamed : one)))}
                    onDeleted={(id) => {
                      setBundles((current) => current.filter((one) => one.id !== id))
                      rows.close(id)
                    }}
                  />
                </RowEditor>
              </li>
            )
          })}
        </ul>
      )}
    </details>
  )
}

export default QuoteBundleManager
