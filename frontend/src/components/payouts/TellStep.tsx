import { type ReactNode, useState } from 'react'
import type { Payout, PayoutBoard } from '../../api/types.ts'
import { formatMoney } from '../../lib/format.ts'
import { paidPayouts, paidNotice, waitingPayouts } from '../../lib/payouts.ts'
import { copyText } from '../../lib/share.ts'
import ActionBar from '../ActionBar.tsx'
import LaborReceiptLinks from '../labor/LaborReceiptLinks.tsx'
import LineShareLink from '../LineShareLink.tsx'
import Money from '../Money.tsx'

type Props = { board: PayoutBoard; busy: boolean; notice?: ReactNode; onTold: (payout: Payout) => void; onUndo: (payout: Payout) => void; onBack: () => void; onFinish: (noNotice: boolean) => void }

function Told({ payout, busy, onUndo }: { payout: Payout; busy: boolean; onUndo: (payout: Payout) => void }) {
  const { name, total, toldAt, changed, items } = payout
  return (
    <li className="payout-row" data-state={toldAt ? 'paid' : 'waiting'}>
      <span className="payout-row__mark" aria-hidden="true">
        {toldAt ? '✓' : ''}
      </span>
      <span className="payout-row__who">
        <strong>{name}</strong>
        <span className="muted">{toldAt ? '已通知' : '還沒通知'}</span>
      </span>
      <Money amount={total} />
      {!changed && (
        <button type="button" className="button button--quiet button--small" aria-label={`復原付款：${name}`} disabled={busy} onClick={() => onUndo(payout)}>
          復原付款
        </button>
      )}
      <span className="payout-row__receipt">
        <LaborReceiptLinks payee={name} paid={items} from="/money/pay" />
      </span>
    </li>
  )
}

function TellStep({ board, busy, notice, onTold, onUndo, onBack, onFinish }: Props) {
  const [skipped, setSkipped] = useState<ReadonlySet<number>>(new Set())
  const [copied, setCopied] = useState(0)
  const paid = paidPayouts(board)
  const waiting = waitingPayouts(board)
  const current = paid.find(({ id, toldAt }) => !toldAt && !skipped.has(id))
  const untold = paid.filter(({ toldAt }) => !toldAt)
  const total = paid.reduce((sum, payout) => sum + payout.total, 0)

  return (
    <>
      <section className="card payout-sum" aria-label="付款結果">
        <p className="payout-sum__line" role="status">
          <span>✓ {paid.length} 位付好了，共</span>
          <Money amount={total} />
        </p>
        <p className="muted">{untold.length === 0 ? '每一位都通知了。' : `還有 ${untold.length} 位沒通知${current ? '' : '，跳過的師傅會列在「今天收尾」'}。`}</p>
      </section>
      {notice}
      {waiting.length > 0 && (
        <div className="notice notice--action">
          <span>還有 {waiting.length} 位沒付</span>
          <button type="button" className="button button--secondary button--small" onClick={onBack}>
            回去付
          </button>
        </div>
      )}
      {current && (
        <section className="card stack" aria-label={`通知${current.name}`}>
          <h2 className="payout-tell__title">通知{current.name}</h2>
          <p className="pre-wrap payout-tell__text">{paidNotice(current)}</p>
          <button
            type="button"
            className="button button--secondary button--small payout-tell__copy"
            onClick={async () => {
              if (await copyText(paidNotice(current))) {
                setCopied(current.id)
              }
            }}
          >
            {copied === current.id ? '已複製' : '複製文字'}
          </button>
        </section>
      )}
      <section className="stack" aria-label="這次付的">
        <h2 className="section-title">這次付的</h2>
        <ol className="group payout-rows">
          {paid.map((payout) => (
            <Told key={payout.id} payout={payout} busy={busy} onUndo={onUndo} />
          ))}
        </ol>
        {current && (
          <button type="button" className="button button--quiet" disabled={busy} onClick={() => onFinish(true)}>
            不通知了，結束這次付款
          </button>
        )}
      </section>
      <ActionBar>
        {current ? (
          <>
            <button type="button" className="button button--secondary" aria-label={`先跳過${current.name}`} onClick={() => setSkipped((ids) => new Set([...ids, current.id]))}>
              先跳過
            </button>
            <LineShareLink className="button button--line" label={`傳給${current.name}：付款通知 ${formatMoney(current.total)}`} message={paidNotice(current)} onShared={() => onTold(current)}>
              {`傳給${current.name}`}
            </LineShareLink>
          </>
        ) : (
          <button type="button" className="button button--primary" disabled={busy} onClick={() => onFinish(false)}>
            完成
          </button>
        )}
      </ActionBar>
    </>
  )
}

export default TellStep
