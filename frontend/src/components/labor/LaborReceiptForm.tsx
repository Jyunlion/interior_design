import { useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import type { LaborReceiptChoice, LaborReceiptDesk, LaborReceiptInput } from '../../api/types.ts'
import { errorMessage } from '../../api/request.ts'
import { formatMoney, moneyExample, parseMoney } from '../../lib/format.ts'
import { askBookkeeperFrom, maxReceiptName, maxWork, netPaid, workText } from '../../lib/laborReceipts.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import MoneyField from '../MoneyField.tsx'
import PaperPreview from '../wall/PaperPreview.tsx'
import LaborReceiptPaper from './LaborReceiptPaper.tsx'

type Props = {
  desk: LaborReceiptDesk
  startExpense: number
  onSave: (input: LaborReceiptInput) => Promise<LaborReceiptDesk>
  onSaved: (desk: LaborReceiptDesk, print: boolean) => void
  onCancel?: () => void
}

type Field = 'name' | 'lines' | 'withholding' | 'supplement'

const readHeld = (text: string): number | null => (text.trim() === '' ? null : parseMoney(text))

function firstPicks({ choices, receipt }: LaborReceiptDesk, startExpense: number): Set<number> {
  const picked = receipt
    ? choices.filter(({ laborReceipt }) => laborReceipt?.id === receipt.id)
    : choices.filter(({ expenseId, laborReceipt, advance }) => !laborReceipt && (!advance || expenseId === startExpense))
  return new Set(picked.map(({ expenseId }) => expenseId))
}

function firstWorks({ choices, receipt }: LaborReceiptDesk): Record<number, string> {
  const kept = new Map(receipt?.lines.map(({ expenseId, work }) => [expenseId, work]))
  return Object.fromEntries(choices.map((choice) => [choice.expenseId, kept.get(choice.expenseId) ?? workText(choice)]))
}

function LaborReceiptForm({ desk, startExpense, onSave, onSaved, onCancel }: Props) {
  const { receipt, choices, studio, paidOn } = desk
  const [name, setName] = useState(receipt?.name ?? desk.name)
  const [picked, setPicked] = useState(() => firstPicks(desk, startExpense))
  const [works, setWorks] = useState(() => firstWorks(desk))
  const [withholding, setWithholding] = useState(receipt?.withholding?.toString() ?? '')
  const [supplement, setSupplement] = useState(receipt?.supplement?.toString() ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fields = useFieldError<Field>()
  const formId = useId()

  const lines = choices.filter(({ expenseId }) => picked.has(expenseId)).map(({ expenseId, amount }) => ({ expenseId, amount, work: works[expenseId].trim() }))
  const total = lines.reduce((sum, { amount }) => sum + amount, 0)
  const held = { withholding: readHeld(withholding), supplement: readHeld(supplement) }
  const net = netPaid(total, held.withholding, held.supplement)
  const input: LaborReceiptInput = { name: name.trim(), lines, ...held }

  function wrong(): [Field, string] | null {
    if (lines.length === 0) {
      return ['lines', '至少選一筆']
    }
    if (lines.some(({ work }) => !work)) {
      return ['lines', '有一筆還沒寫工作內容']
    }
    if (!input.name) {
      return ['name', '請填姓名']
    }
    for (const [field, text] of [['withholding', withholding], ['supplement', supplement]] as const) {
      const amount = held[field]
      if (text.trim() !== '' && (amount === null || amount < 0)) {
        return [field, moneyExample]
      }
    }
    return (held.withholding ?? 0) + (held.supplement ?? 0) > total ? ['withholding', '兩個加起來超過這張的金額了'] : null
  }

  async function store(print: boolean): Promise<boolean> {
    const problem = wrong()
    if (problem) {
      fields.fail(...problem)
      return false
    }
    setBusy(true)
    setError('')
    try {
      onSaved(await onSave(input), print)
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const { form } = useKeepTyping({ value: [name, [...picked].sort(), works, withholding, supplement], what: '勞務報酬單', save: async () => !busy && store(false) })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!busy) {
      void store(true)
    }
  }

  function toggle({ expenseId }: LaborReceiptChoice) {
    fields.clear('lines')
    setPicked((current) => {
      const next = new Set(current)
      if (!next.delete(expenseId)) {
        next.add(expenseId)
      }
      return next
    })
  }

  const heldField = (field: 'withholding' | 'supplement', label: string, value: string, change: (text: string) => void) => {
    const { ref, ...control } = fields.control(field)
    return (
      <MoneyField
        label={label}
        placeholder="空白手寫"
        value={value}
        inputRef={ref}
        {...control}
        onChange={(text) => {
          fields.clear(field)
          change(text)
        }}
      >
        <ErrorText id={fields.errorId(field)} message={fields.message(field)} />
      </MoneyField>
    )
  }

  return (
    <>
      <form ref={form} id={formId} className="desk__side wall-options" onSubmit={submit} noValidate>
        {!studio.name && (
          <p className="notice notice--warning">
            紙上沒有工作室名稱。<Link to="/studio/brand">去填名稱</Link>
          </p>
        )}
        <section className="wall-options__part" aria-label="這張寫哪幾筆">
          <h2 className="labor-options__title">
            <span>{choices.length > 1 ? '這張寫哪幾筆' : '這筆付款'}</span>
            <Money amount={total} />
          </h2>
          <ul className="labor-choices" {...fields.control('lines')} tabIndex={-1}>
            {choices.map((choice) => (
              <Choice key={choice.expenseId} choice={choice} receiptId={receipt?.id ?? 0} only={choices.length === 1} on={picked.has(choice.expenseId)} work={works[choice.expenseId]} onToggle={() => toggle(choice)}
                onWork={(work) => {
                  fields.clear('lines')
                  setWorks({ ...works, [choice.expenseId]: work })
                }}
              />
            ))}
          </ul>
          {desk.nameOnly && <p className="text-warning">{desk.name}不在通訊錄，這幾筆只看名字算成同一位。不是同一位就取消勾選，另外開一張。</p>}
          <ErrorText id={fields.errorId('lines')} message={fields.message('lines')} />
        </section>
        <section className="wall-options__part">
          <label className="field">
            <span>師傅的姓名</span>
            <input
              className="input"
              value={name}
              maxLength={maxReceiptName}
              autoComplete="off"
              {...fields.control('name')}
              onChange={(event) => {
                fields.clear('name')
                setName(event.target.value)
              }}
            />
            <ErrorText id={fields.errorId('name')} message={fields.message('name')} />
            <span className="hint">要和身分證一樣。身分證字號、地址和簽名在紙上手寫，這裡不存。</span>
          </label>
        </section>
        <section className="wall-options__part">
          <div className="grid-2">
            {heldField('withholding', '扣繳稅額', withholding, setWithholding)}
            {heldField('supplement', '補充保險費', supplement, setSupplement)}
          </div>
          <div className="labor-net">
            {net === null ? <span className="muted">沒填的，紙上留空白手寫</span> : <span>實付 <Money amount={net} /></span>}
            {(withholding.trim() === '' || supplement.trim() === '') && (
              <button
                type="button"
                className="button button--secondary button--small"
                onClick={() => {
                  setWithholding((text) => text.trim() || '0')
                  setSupplement((text) => text.trim() || '0')
                }}
              >
                {withholding.trim() || supplement.trim() ? '另一個沒扣' : '都沒扣'}
              </button>
            )}
          </div>
          {total >= askBookkeeperFrom && <p className="hint">2 萬以上可能要扣繳或補充保險費，請問記帳士。</p>}
        </section>
        <ErrorText message={error} reveal />
      </form>
      <div className="desk__main">
        <PaperPreview>
          <LaborReceiptPaper studio={studio} paidOn={paidOn} receipt={input} number={receipt?.id} />
        </PaperPreview>
      </div>
      <ActionBar>
        {onCancel && (
          <button type="button" className="button button--secondary" onClick={onCancel}>
            取消
          </button>
        )}
        <button type="submit" form={formId} className="button button--primary" disabled={busy}>
          {busy ? '儲存中…' : `${receipt ? '存好' : '開單'}並列印${total > 0 ? ` ${formatMoney(total)}` : ''}`}
        </button>
      </ActionBar>
    </>
  )
}

type ChoiceProps = { choice: LaborReceiptChoice; receiptId: number; only: boolean; on: boolean; work: string; onToggle: () => void; onWork: (work: string) => void }

function Choice({ choice, receiptId, only, on, work, onToggle, onWork }: ChoiceProps) {
  const { caseName, trade, amount, advance, laborReceipt } = choice
  const what = [caseName, trade].filter(Boolean).join('・')
  const taken = laborReceipt !== null && laborReceipt.id !== receiptId
  return (
    <li>
      {(!only || taken) && (
        <label className="labor-choice">
          <input type="checkbox" checked={on} disabled={taken} onChange={onToggle} />
          <span>
            {what}
            {(taken || advance) && <span className="muted">{taken ? '開過單了' : '幫業主代墊'}</span>}
          </span>
          <Money amount={amount} />
        </label>
      )}
      {on && (
        <label className="field">
          <span className={only ? undefined : 'visually-hidden'}>{only ? '紙上寫的案名與工作內容' : `紙上寫的案名與工作內容：${what} ${formatMoney(amount)}`}</span>
          <input className="input" value={work} maxLength={maxWork} onChange={(event) => onWork(event.target.value)} />
        </label>
      )}
    </li>
  )
}

export default LaborReceiptForm
