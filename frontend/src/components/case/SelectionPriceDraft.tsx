import { useState } from 'react'
import { useNavigate } from 'react-router'
import { api, errorMessage } from '../../api/client.ts'
import type { Selection } from '../../api/types.ts'
import { priceDeltaText, signedMoney, sumPrices, untaxedNote } from '../../lib/selectionPrice.ts'
import { earlierChangeOrder, selectionTitle, unbilledDifferences } from '../../lib/selections.ts'
import ErrorText from '../ErrorText.tsx'

type Props = { caseId: number; selections: Selection[]; taxRate: number; quoteConfirmed: boolean }

function PriceDraft({ caseId, selections, taxRate, quoteConfirmed, priced }: Props & { priced: Selection[] }) {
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
      <p className="hint">只會存成草稿，你看過再傳給業主簽。{!quoteConfirmed && '報價還沒確認的話，也可以直接改報價。'}</p>
    </section>
  )
}

function SelectionPriceDraft(props: Props) {
  const priced = unbilledDifferences(props.selections)
  return priced.length > 0 ? <PriceDraft {...props} priced={priced} /> : null
}

export default SelectionPriceDraft
