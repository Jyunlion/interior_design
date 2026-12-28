import { useState } from 'react'
import type { CrewBankAccount } from '../../api/types.ts'
import { bankText, spacedAccount } from '../../lib/banks.ts'
import { formatMoney } from '../../lib/format.ts'
import { copyText } from '../../lib/share.ts'

type Row = { what: string; shown: string; copied: string }

function CopyRows({ account, total }: { account: CrewBankAccount | null; total: number }) {
  const [last, setLast] = useState('')
  const [failed, setFailed] = useState(false)
  const rows: Row[] = [
    ...(account
      ? [
          { what: '銀行代碼', shown: bankText({ code: account.bankCode, name: account.bankName }), copied: account.bankCode },
          { what: '帳號', shown: spacedAccount(account.accountNo), copied: account.accountNo },
        ]
      : []),
    { what: '金額', shown: formatMoney(total), copied: String(total) },
  ]

  async function copy({ what, copied }: Row) {
    const done = await copyText(copied)
    setLast(done ? what : '')
    setFailed(!done)
  }

  return (
    <div className="copy-rows">
      {rows.map((row) => (
        <button key={row.what} type="button" className="copy-row" data-copied={last === row.what || undefined} onClick={() => void copy(row)}>
          <span className="copy-row__what">{row.what}</span>{' '}
          <span className="copy-row__value">{row.shown}</span>{' '}
          <span className="copy-row__do">
            {last === row.what ? '✓ 已複製' : '複製'}
          </span>
        </button>
      ))}
      <span className="visually-hidden" role="status">
        {last && `已複製${last}`}
      </span>
      {failed && <p className="copy-rows__failed text-danger">這個瀏覽器不能複製，請照著輸入。</p>}
    </div>
  )
}

export default CopyRows
