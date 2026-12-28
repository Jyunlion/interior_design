import { useState } from 'react'
import type { CrewBankAccount } from '../api/types.ts'
import { accountDigits, bankText, readAccount, readBank, spacedAccount, suggestedBanks } from '../lib/banks.ts'
import { useFieldError } from '../lib/useFieldError.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import ErrorText from './ErrorText.tsx'
import '../styles/bank-account-form.css'
import { errorMessage } from '../api/request.ts'

type Props = {
  name: string
  initial?: CrewBankAccount | null
  hint?: string
  onSave: (account: CrewBankAccount) => Promise<void>
  onCancel?: () => void
}

function BankAccountForm({ name, initial, hint, onSave, onCancel }: Props) {
  const [bank, setBank] = useState(initial ? bankText({ code: initial.bankCode, name: initial.bankName }) : '')
  const [accountNo, setAccountNo] = useState(initial?.accountNo ?? '')
  const [holder, setHolder] = useState(initial?.holder ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const invalid = useFieldError<'bank' | 'accountNo'>()
  const known = readBank(bank)
  const suggestions = known?.name ? [] : suggestedBanks(bank)
  const digits = accountDigits(accountNo)

  async function save(): Promise<boolean> {
    const read = readAccount({ bank, accountNo, holder })
    if ('error' in read) {
      invalid.fail(read.field, read.error)
      return false
    }
    setBusy(true)
    try {
      await onSave(read.account)
      setError('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const { form, submit } = useKeepTyping({ value: [bank, accountNo, holder], what: `${name}的帳號`, save })

  return (
    <form ref={form} className="stack bank-form" aria-label={`${name}的匯款帳號`} noValidate onSubmit={submit}>
      <div className="field">
        <label>
          <span>銀行</span>
          <input
            className="input"
            autoComplete="off"
            placeholder="名稱或代碼，例：中信、822"
            value={bank}
            {...invalid.control('bank')}
            onChange={(event) => {
              setBank(event.target.value)
              invalid.clear('bank')
            }}
          />
        </label>
        {suggestions.length > 0 && (
          <div className="chip-row" role="group" aria-label="點選銀行">
            {suggestions.map((suggested) => (
              <button
                key={suggested.code}
                type="button"
                className="chip-link"
                onClick={() => {
                  setBank(bankText(suggested))
                  invalid.clear('bank')
                }}
              >
                {bankText(suggested)}
              </button>
            ))}
          </div>
        )}
        {known?.name && !bank.includes(known.name) && <span className="hint">{bankText(known)}</span>}
        <ErrorText id={invalid.errorId('bank')} message={invalid.message('bank')} />
      </div>
      <label className="field">
        <span>帳號</span>
        <input
          className="input bank-form__no"
          inputMode="numeric"
          autoComplete="off"
          value={accountNo}
          {...invalid.control('accountNo')}
          onChange={(event) => {
            setAccountNo(event.target.value)
            invalid.clear('accountNo')
          }}
        />
        {/^\d{6,}$/.test(digits) && (
          <span className="hint bank-form__reading">
            {spacedAccount(digits)}（{digits.length} 碼）
          </span>
        )}
        <ErrorText id={invalid.errorId('accountNo')} message={invalid.message('accountNo')} />
      </label>
      <label className="field">
        <span>戶名（選填）</span>
        <input className="input" autoComplete="off" maxLength={40} value={holder} onChange={(event) => setHolder(event.target.value)} />
      </label>
      {hint && <p className="hint">{hint}</p>}
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        {onCancel && (
          <button type="button" className="button button--secondary" onClick={onCancel}>
            取消
          </button>
        )}
        <button type="submit" className={`button ${onCancel ? 'button--primary' : 'button--secondary'}`} disabled={busy}>
          {busy ? '儲存中…' : '存帳號'}
        </button>
      </div>
    </form>
  )
}

export default BankAccountForm
