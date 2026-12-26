import type { Payout } from '../../api/types.ts'
import { paidText, sumOfItems, whatFor } from '../../lib/payouts.ts'
import Money from '../Money.tsx'

type Props = { payouts: Payout[]; currentId: number | null; busy: boolean; onOpen: (id: number) => void; onUndo: (payout: Payout) => void }

function PayoutRows({ payouts, currentId, busy, onOpen, onUndo }: Props) {
  return (
    <ol className="group payout-rows">
      {payouts.map((payout) => {
        const { id, name, items, total, changed, paidAt, toldAt } = payout
        const current = id === currentId
        return (
          <li key={id} className="payout-row" data-state={paidAt ? 'paid' : current ? 'current' : 'waiting'}>
            <span className="payout-row__mark" aria-hidden="true">
              {paidAt ? '✓' : ''}
            </span>
            {paidAt ? (
              <>
                <span className="payout-row__who">
                  <strong>{name}</strong>
                  <span className="muted">{[paidText(payout), toldAt ? '已通知' : ''].filter(Boolean).join('・')}</span>
                </span>
                <Money amount={total} />
                {!changed && (
                  <button type="button" className="button button--quiet button--small" aria-label={`復原付款：${name}`} disabled={busy} onClick={() => onUndo(payout)}>
                    復原
                  </button>
                )}
              </>
            ) : (
              <button type="button" className="payout-row__open" aria-current={current ? 'step' : undefined} onClick={() => onOpen(id)}>
                <span className="payout-row__who">
                  <strong>{name}</strong>
                  <span className="muted">{changed ? '款項剛改過' : whatFor(items)}</span>
                </span>
                <Money amount={changed ? sumOfItems(items) : total} />
              </button>
            )}
          </li>
        )
      })}
    </ol>
  )
}

export default PayoutRows
