import { useState } from 'react'
import { useNavigate } from 'react-router'
import { api, errorMessage } from '../../api/client.ts'
import type { Selection } from '../../api/types.ts'
import { priceDeltaText, signedMoney, sumPrices, untaxedNote } from '../../lib/selectionPrice.ts'
import { earlierChangeOrder, selectionTitle, unbilledDifferences } from '../../lib/selections.ts'
import ErrorText from '../ErrorText.tsx'

type Props = { caseId: number; selections: Selection[]; taxRate: number; quoteConfirmed: boolean; run: (action: () => Promise<unknown>) => Promise<boolean> }

function PriceDraft({ caseId, selections, taxRate, quoteConfirmed, run, priced }: Props & { priced: Selection[] }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const total = sumPrices(priced)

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
    <section className="notice notice--warning stack" aria-label="選材價差">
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
                <span className="selection-price">{priceDeltaText(selection.priceDelta)}</span>
              </div>
              {earlier && <p className="text-danger">這項之前的價差已開在變更單 #{earlier}，草稿的金額要扣掉重複的部分。</p>}
            </li>
          )
        })}
      </ul>
      <ErrorText message={error} />
      <button type="button" className="button button--primary" disabled={busy} onClick={() => void createDraft()}>
        做成變更單草稿
      </button>
      <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => void settle()}>
        不用另開變更單
      </button>
      <p className="hint">只會存成草稿，你看過再傳給業主簽。{!quoteConfirmed && '報價還沒確認的話，也可以直接改報價。'}價差已經算進報價或不收的話，按「不用另開變更單」，首頁就不再提醒。</p>
    </section>
  )
}

function SelectionPriceDraft(props: Props) {
  const priced = unbilledDifferences(props.selections)
  return priced.length > 0 ? <PriceDraft {...props} priced={priced} /> : null
}

export default SelectionPriceDraft
