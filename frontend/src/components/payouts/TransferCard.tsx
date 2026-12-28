import { useState } from 'react'
import type { CrewBankAccount, Payout } from '../../api/types.ts'
import { formatMoney, formatNearDate } from '../../lib/format.ts'
import { itemText, sumOfItems } from '../../lib/payouts.ts'
import BankAccountForm from '../BankAccountForm.tsx'
import Money from '../Money.tsx'
import WithholdingHint from '../labor/WithholdingHint.tsx'
import CopyRows from './CopyRows.tsx'

type Props = { payout: Payout; byCash: boolean; onByCash: (byCash: boolean) => void; onAccount: (account: CrewBankAccount) => Promise<void> }

function Account({ payout, onAccount }: Pick<Props, 'payout' | 'onAccount'>) {
  const [editing, setEditing] = useState(false)
  const { name, bankAccount, contactId, total, namesakes } = payout
  if (namesakes && !contactId) {
    return (
      <>
        <CopyRows account={null} total={total} />
        <div className="transfer__account">
          <p className="transfer__missing">不只一位叫{name}</p>
          <p className="hint">看下面是哪一案，再照他本人給的帳號轉。要記住帳號，先在通訊錄幫兩位取不同的名稱，再把支出的付款對象改成那個名稱。</p>
        </div>
      </>
    )
  }
  if (!bankAccount || editing) {
    return (
      <>
        {!bankAccount && <CopyRows account={null} total={total} />}
        <div className="transfer__account">
          {!bankAccount && <p className="transfer__missing">還沒有{name}的帳號</p>}
          <BankAccountForm
            name={name}
            initial={bankAccount}
            hint={`只有你看得到。${contactId ? '' : `會把${name}加進師傅通訊錄。`}`}
            onSave={async (account) => {
              await onAccount(account)
              setEditing(false)
            }}
            onCancel={bankAccount ? () => setEditing(false) : undefined}
          />
        </div>
      </>
    )
  }
  return (
    <>
      <CopyRows account={bankAccount} total={total} />
      <p className="transfer__holder">
        <span>{bankAccount.holder ? `戶名 ${bankAccount.holder}` : '沒寫戶名'}</span>
        <button type="button" className="button button--quiet button--small" aria-label={`改帳號：${name}`} onClick={() => setEditing(true)}>
          改帳號
        </button>
      </p>
    </>
  )
}

function TransferCard({ payout, byCash, onByCash, onAccount }: Props) {
  const { name, items, total, changed, nameOnly } = payout
  return (
    <section className="card transfer" aria-label={`付給${name}`}>
      <div className="transfer__head">
        <h2>{name}</h2>
        <div className="segmented transfer__how" role="group" aria-label="怎麼付">
          {[false, true].map((cash) => (
            <button key={String(cash)} type="button" className={`segmented__option${byCash === cash ? ' segmented__option--active' : ''}`} aria-pressed={byCash === cash} onClick={() => onByCash(cash)}>
              {cash ? '現金' : '轉帳'}
            </button>
          ))}
        </div>
      </div>
      {!changed && nameOnly && (
        <p className="notice notice--warning">
          {name}不在通訊錄，這 {items.length} 筆只看名字算成同一位。不是同一位就先別轉，按「改名單」分次付。
        </p>
      )}
      {!changed && <WithholdingHint items={items} />}
      {changed ? (
        <div className="notice notice--warning stack" role="alert">
          <p>
            <strong>
              款項剛改過：原本 {formatMoney(total)}，現在 {formatMoney(sumOfItems(items))}
            </strong>
          </p>
          <p>按下面的按鈕改成最新的金額，再轉帳。</p>
        </div>
      ) : byCash ? (
        <p className="transfer__cash">
          <span>付現金</span>
          <Money amount={total} />
        </p>
      ) : (
        <Account key={payout.id} payout={payout} onAccount={onAccount} />
      )}
      <ul className="transfer__items" aria-label="這筆包含">
        {items.map((item) => (
          <li key={item.expenseId}>
            <span>
              {itemText(item)} <span className="muted">{formatNearDate(item.spentOn)}</span>
            </span>
            <Money amount={item.amount} />
          </li>
        ))}
      </ul>
    </section>
  )
}

export default TransferCard
