import { useState } from 'react'
import { payoutsApi } from '../../api/payouts.ts'
import type { CrewBankAccount, CrewContact } from '../../api/types.ts'
import { bankText, spacedAccount } from '../../lib/banks.ts'
import { copyText } from '../../lib/share.ts'
import BankAccountForm from '../BankAccountForm.tsx'
import DeleteConfirm from '../DeleteConfirm.tsx'
import '../../styles/crew-book.css'

type Props = { contact: CrewContact; account: CrewBankAccount | null; onChanged: () => void }

function CrewBankCard({ contact, account, onChanged }: Props) {
  const [mode, setMode] = useState<'shown' | 'editing' | 'deleting'>('shown')
  const [copied, setCopied] = useState(false)

  async function save(input: CrewBankAccount) {
    await payoutsApi.saveAccount(contact.id, input)
    setMode('shown')
    setCopied(false)
    onChanged()
  }

  async function remove() {
    await payoutsApi.deleteAccount(contact.id)
    setMode('shown')
    onChanged()
  }

  if (mode === 'editing') {
    return (
      <section className="crew-insurance crew-bank" aria-label="匯款帳號">
        <h3>匯款帳號</h3>
        <BankAccountForm name={contact.name} initial={account} hint="只有你看得到，師傅和業主的連結都不會出現。" onSave={save} onCancel={() => setMode('shown')} />
      </section>
    )
  }
  return (
    <section className="crew-insurance crew-bank" aria-label="匯款帳號">
      <div className="crew-insurance__line">
        <h3>匯款帳號</h3>
        <p>
          {account ? (
            <>
              {bankText({ code: account.bankCode, name: account.bankName })}
              <br />
              <span className="money">{spacedAccount(account.accountNo)}</span>
              {account.holder && <> {account.holder}</>}
            </>
          ) : (
            '還沒填'
          )}
        </p>
        <button type="button" className="button button--quiet button--small" onClick={() => setMode('editing')}>
          {account ? '編輯' : '填寫'}
        </button>
      </div>
      {account && mode === 'shown' && (
        <div className="button-row crew-bank__do">
          <button type="button" className="button button--secondary button--small" onClick={async () => setCopied(await copyText(account.accountNo))}>
            {copied ? '已複製帳號' : '複製帳號'}
          </button>
          <button type="button" className="button button--danger-text button--small" onClick={() => setMode('deleting')}>
            刪除帳號
          </button>
        </div>
      )}
      {mode === 'deleting' && <DeleteConfirm label={`${contact.name}的匯款帳號`} consequence="付款時要重新跟師傅要帳號。" linkSent={false} onDelete={remove} onCancel={() => setMode('shown')} />}
    </section>
  )
}

export default CrewBankCard
