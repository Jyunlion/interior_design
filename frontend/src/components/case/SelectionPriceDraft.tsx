import { useState } from 'react'
import { useNavigate } from 'react-router'
import type { Selection } from '../../api/types.ts'
import { signedMoney, untaxedNote } from '../../lib/selectionPrice.ts'
import { earlierChangeOrder, priceOwed, unbilledDifferences } from '../../lib/selections.ts'
import ErrorText from '../ErrorText.tsx'
import { selectionsApi } from '../../api/selections.ts'
import { errorMessage } from '../../api/request.ts'
import { selectionTitle } from '../../lib/selectionDecisions.ts'

type Props = { caseId: number; selections: Selection[]; taxRate: number; unsignedQuote: boolean; signed: boolean; onOpen: (selection: Selection) => void; run: (action: () => Promise<unknown>) => Promise<boolean> }

function PriceDraft({ caseId, selections, taxRate, unsignedQuote, signed, onOpen, run, priced }: Props & { priced: Selection[] }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const hint = signed
    ? '草稿你看過再傳給業主簽。價差已算進報價或不收，就按「不用另開變更單」。'
    : unsignedQuote
      ? '放進去之前會先列出改哪一項、總計變多少。'
      : '還沒有報價。建立報價後，再從這裡把價差放進去。'
  const total = priced.reduce((sum, selection) => sum + priceOwed(selection), 0)

  async function createDraft() {
    setBusy(true)
    try {
      const order = await selectionsApi.selectionChangeOrder(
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
      selectionsApi.settleSelectionPrices(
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
              {unsignedQuote && (
                <button type="button" className="button button--secondary button--small" aria-label={`放進報價：${selectionTitle(selection)}`} onClick={() => onOpen(selection)}>
                  放進報價
                </button>
              )}
              {!unsignedQuote && Boolean(selection.priceCovered) && (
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
        {!unsignedQuote && (
          <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => void createDraft()}>
            做成變更單草稿
          </button>
        )}
        <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => void settle()}>
          {signed ? '不用另開變更單' : '都不用算進報價'}
        </button>
      </div>
      <p className="hint">{hint}</p>
    </section>
  )
}

function SelectionPriceDraft(props: Props) {
  const priced = unbilledDifferences(props.selections)
  return priced.length > 0 ? <PriceDraft {...props} priced={priced} /> : null
}

export default SelectionPriceDraft
