import { useState } from 'react'
import { useNavigate } from 'react-router'
import { api, errorMessage } from '../../api/client.ts'
import type { Selection } from '../../api/types.ts'
import { signedMoney, untaxedNote } from '../../lib/selectionPrice.ts'
import { earlierChangeOrder, priceOwed, selectionTitle, unbilledDifferences } from '../../lib/selections.ts'
import ErrorText from '../ErrorText.tsx'

type Props = { caseId: number; selections: Selection[]; taxRate: number; quoteConfirmed: boolean; run: (action: () => Promise<unknown>) => Promise<boolean> }

function PriceDraft({ caseId, selections, taxRate, quoteConfirmed, run, priced }: Props & { priced: Selection[] }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const total = priced.reduce((sum, selection) => sum + priceOwed(selection), 0)

  async function createDraft() {
    setBusy(true)
    try {
      const order = await api.selectionChangeOrder(
        caseId,
        priced.map((selection) => selection.id),
      )
      navigate(`/change-orders/${order.id}`)
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  async function settle() {
    setBusy(true)
    await run(() =>
      api.settleSelectionPrices(
        caseId,
        priced.map((selection) => selection.id),
        true,
      ),
    )
    setBusy(false)
  }

  return (
    <section className="stack" aria-label="選材價差">
      <strong>
        業主選的有 {priced.length} 項和報價有價差
        {priced.length > 1 && total !== 0 && `，合計${signedMoney(total)}`}
        {untaxedNote(taxRate)}
      </strong>
      <ul className="selection-list">
        {priced.map((selection) => {
          const earlier = earlierChangeOrder(selections, selection)
          return (
            <li key={selection.id}>
              <div className="row">
                <span>{selectionTitle(selection)}</span>
                <span className="selection-price">{signedMoney(priceOwed(selection))}</span>
              </div>
              {Boolean(selection.priceCovered) && (
                <p className="muted">
                  之前那款{signedMoney(selection.priceCovered ?? 0)}，{earlier ? `已開在變更單 #${earlier}` : '另外處理了'}，這次只開差額。
                </p>
              )}
            </li>
          )
        })}
      </ul>
      <ErrorText message={error} />
      <div className="button-row">
        <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => void createDraft()}>
          做成變更單草稿
        </button>
        <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => void settle()}>
          不用另開變更單
        </button>
      </div>
      <p className="hint">草稿你看過再傳給業主簽。{!quoteConfirmed && '報價還沒確認的話，也可以直接改報價。'}價差已算進報價或不收，就按「不用另開變更單」。</p>
    </section>
  )
}

function SelectionPriceDraft(props: Props) {
  const priced = unbilledDifferences(props.selections)
  return priced.length > 0 ? <PriceDraft {...props} priced={priced} /> : null
}

export default SelectionPriceDraft
