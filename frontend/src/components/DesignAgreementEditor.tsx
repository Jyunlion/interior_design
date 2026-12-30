import UndoNotice from './UndoNotice.tsx'
import { useUndoableRemoval } from '../lib/useUndoableRemoval.ts'
import { useCallback, useState } from 'react'
import type { DesignAgreement, DesignCreditMode, DesignFeeMode } from '../api/types.ts'
import { autosaveStatusText } from '../lib/autosave.ts'
import {
  agreementProblem,
  isAgreementMoney,
  maxDeliverables,
  maxInstallments,
  newDeliverable,
  newInstallment,
  percentLeft,
  settleAgreementMoney,
  previewAgreement,
  toAgreementDraft,
  toAgreementInput,
  unusedDeliverables,
  type AgreementField,
  type DesignAgreementDraft,
  type DraftDeliverable,
  type DraftInstallment,
} from '../lib/designAgreements.ts'
import { formatMoney, todayInTaipei } from '../lib/format.ts'
import { extendedValidUntil, maxQuoteValidDaysAway } from '../lib/quoteValidity.ts'
import { BUSINESS_TAX_PERCENT } from '../lib/tax.ts'
import { useAutosave } from '../lib/useAutosave.ts'
import { useFieldError } from '../lib/useFieldError.ts'
import { useStudioGate } from '../lib/useStudioGate.ts'
import ActionBar from './ActionBar.tsx'
import DesignAgreementSheet from './DesignAgreementSheet.tsx'
import ErrorText from './ErrorText.tsx'
import Money from './Money.tsx'
import MoneyReading from './MoneyReading.tsx'
import ProposalDelete from './ProposalDelete.tsx'
import StudioGateNotice from './StudioGateNotice.tsx'
import '../styles/design-agreement.css'
import { designApi } from '../api/design.ts'
import { errorMessage } from '../api/request.ts'
import { addDays } from '../lib/dateText.ts'

const feeModes: { key: DesignFeeMode; label: string }[] = [
  { key: 'area', label: '每坪計價' },
  { key: 'lump', label: '總價' },
]

const creditModes: { key: DesignCreditMode; label: string }[] = [
  { key: 'none', label: '不折抵' },
  { key: 'percent', label: '折幾 %' },
  { key: 'amount', label: '固定金額' },
]

type TextField = Exclude<AgreementField, 'deliverables' | 'installments' | 'validUntil' | 'terms'>

type Props = {
  agreement: DesignAgreement
  onSent: (agreement: DesignAgreement) => void
  onDeleted: () => void
}

function DesignAgreementEditor({ agreement, onSent, onDeleted }: Props) {
  const [draft, setDraft] = useState(() => toAgreementDraft(agreement))
  const [edits, setEdits] = useState(0)
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const field = useFieldError<AgreementField>()
  const studioGate = useStudioGate('contact')

  const save = useCallback((value: DesignAgreementDraft) => designApi.updateDesignAgreement(agreement.id, toAgreementInput(value)), [agreement.id])
  const { flush, stop, saveState, saveError } = useAutosave(save, draft, edits)

  const handling = busy || studioGate.checking
  const today = todayInTaipei()
  const shown = previewAgreement(agreement, draft)
  const left = percentLeft(draft.installments)
  const deliverableChips = draft.deliverables.length < maxDeliverables ? unusedDeliverables(draft.deliverables) : []

  function change(update: Partial<DesignAgreementDraft>, ...fixed: AgreementField[]) {
    setDraft((current) => ({ ...current, ...update }))
    setEdits((count) => count + 1)
    setError('')
    fixed.forEach(field.clear)
  }

  function changeDeliverable(key: number, update: Partial<DraftDeliverable>) {
    change({ deliverables: draft.deliverables.map((line) => (line.key === key ? { ...line, ...update } : line)) }, 'deliverables')
  }

  function changeInstallment(key: number, update: Partial<DraftInstallment>) {
    change({ installments: draft.installments.map((line) => (line.key === key ? { ...line, ...update } : line)) }, 'installments')
  }

  const deliverableRemoval = useUndoableRemoval(draft.deliverables, (deliverables) => change({ deliverables }, 'deliverables'))
  const installmentRemoval = useUndoableRemoval(draft.installments, (installments) => change({ installments }, 'installments'))

  function numberField(name: TextField, label: string, options: { placeholder?: string; decimal?: boolean } = {}) {
    return (
      <div className="stack">
        <label className="field">
          <span>{label}</span>
          <input
            className="input"
            inputMode={options.decimal ? 'decimal' : 'numeric'}
            maxLength={14}
            placeholder={options.placeholder}
            value={draft[name]}
            onChange={(event) => change({ [name]: event.target.value }, name)}
            onBlur={() => isAgreementMoney(name) && setDraft((current) => settleAgreementMoney(current, name))}
            {...field.control(name)}
          />
        </label>
        <ErrorText message={field.message(name)} id={field.errorId(name)} />
        {isAgreementMoney(name) && <MoneyReading text={draft[name]} explained={field.message(name) !== ''} />}
      </div>
    )
  }

  async function send() {
    setBusy(true)
    try {
      if (await flush()) {
        onSent(await designApi.sendDesignAgreement(agreement.id))
      }
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function requestSend() {
    const problem = agreementProblem(draft, today)
    if (problem) {
      setPreview(false)
      field.fail(problem.field, problem.message)
      return
    }
    studioGate.guard(() => void send())
  }

  async function remove() {
    stop()
    await designApi.deleteDesignAgreement(agreement.id)
    onDeleted()
  }

  return (
    <>
      {preview && <DesignAgreementSheet agreement={shown} />}
      <div className="stack" hidden={preview}>
        <h2>設計費</h2>
        <div className="segmented" role="group" aria-label="計價方式">
          {feeModes.map((mode) => (
            <button
              key={mode.key}
              type="button"
              aria-pressed={draft.feeMode === mode.key}
              className={`segmented__option${draft.feeMode === mode.key ? ' segmented__option--active' : ''}`}
              onClick={() => change({ feeMode: mode.key }, 'area', 'unitPrice', 'lumpSum')}
            >
              {mode.label}
            </button>
          ))}
        </div>
        {draft.feeMode === 'area' ? (
          <div className="grid-2">
            {numberField('area', '坪數', { placeholder: '例：28.5', decimal: true })}
            {numberField('unitPrice', '每坪單價', { placeholder: '例：3500' })}
          </div>
        ) : (
          numberField('lumpSum', '設計費總價', { placeholder: '例：100000' })
        )}
        <label className="checkbox">
          <input type="checkbox" checked={draft.taxRate > 0} onChange={(event) => change({ taxRate: event.target.checked ? BUSINESS_TAX_PERCENT : 0 })} />
          <span>
            加 {BUSINESS_TAX_PERCENT}% 營業稅（開發票）
            {shown.tax > 0 && (
              <span className="hint">
                {' '}
                營業稅 <Money amount={shown.tax} />
              </span>
            )}
          </span>
        </label>

        <h2>之後簽工程約，折抵設計費</h2>
        <div className="segmented" role="group" aria-label="設計費折抵">
          {creditModes.map((mode) => (
            <button
              key={mode.key}
              type="button"
              aria-pressed={draft.creditMode === mode.key}
              className={`segmented__option${draft.creditMode === mode.key ? ' segmented__option--active' : ''}`}
              onClick={() => change({ creditMode: mode.key }, 'creditPercent', 'creditAmount')}
            >
              {mode.label}
            </button>
          ))}
        </div>
        {draft.creditMode === 'percent' && numberField('creditPercent', '折抵設計費的 %', { placeholder: '例：50' })}
        {draft.creditMode === 'amount' && numberField('creditAmount', '折抵金額（未稅）', { placeholder: '例：30000' })}
        {shown.credit > 0 && (
          <p className="hint">
            工程報價可折抵 <Money amount={shown.credit} />
            {shown.tax > 0 && '（未稅，營業稅會一起變少）'}，各期設計費照收。
          </p>
        )}

        <h2>交付項目</h2>
        <ul className="agreement-lines">
          {draft.deliverables.map((line, index) => (
            <li key={line.key} className="agreement-line">
              <input
                className="input"
                aria-label={`第 ${index + 1} 項名稱`}
                maxLength={40}
                placeholder="名稱"
                value={line.name}
                onChange={(event) => changeDeliverable(line.key, { name: event.target.value })}
              />
              <input
                className="input"
                aria-label={`第 ${index + 1} 項數量`}
                inputMode="numeric"
                maxLength={3}
                placeholder="數量"
                value={line.count}
                onChange={(event) => changeDeliverable(line.key, { count: event.target.value })}
              />
              <input
                className="input"
                aria-label={`第 ${index + 1} 項單位`}
                maxLength={10}
                placeholder="單位"
                value={line.unit}
                onChange={(event) => changeDeliverable(line.key, { unit: event.target.value })}
              />
              <button
                type="button"
                className="button button--danger-text"
                aria-label={`刪除第 ${index + 1} 項${line.name}`}
                onClick={() => deliverableRemoval.remove(line, line.name.trim() && `${line.name.trim()} ${line.count}${line.unit}`)}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
        <UndoNotice removal={deliverableRemoval} />
        <div className="chip-row" role="group" aria-label="加交付項目" tabIndex={-1} {...field.control('deliverables')}>
          {deliverableChips.map((chip) => (
            <button key={chip.label} type="button" className="chip-link" onClick={() => change({ deliverables: [...draft.deliverables, newDeliverable(chip.name, chip.unit)] }, 'deliverables')}>
              ＋ {chip.label}
            </button>
          ))}
        </div>
        <ErrorText message={field.message('deliverables')} id={field.errorId('deliverables')} />

        <div className="grid-2">
          {numberField('includedRevisions', '包含修改次數')}
          {numberField('extraRevisionFee', '每多改一次加收', { placeholder: '空白＝另議' })}
          {numberField('expectedDays', '預計天數', { placeholder: '空白＝不列' })}
        </div>

        <h2>付款方式</h2>
        <ul className="agreement-lines">
          {draft.installments.map((line, index) => (
            <li key={line.key} className="agreement-line agreement-line--installment">
              <input
                className="input"
                aria-label={`第 ${index + 1} 期名稱`}
                maxLength={40}
                placeholder="期別名稱"
                value={line.name}
                onChange={(event) => changeInstallment(line.key, { name: event.target.value })}
              />
              <input
                className="input"
                aria-label={`第 ${index + 1} 期比例 %`}
                inputMode="numeric"
                maxLength={3}
                placeholder="%"
                value={line.percent}
                onChange={(event) => changeInstallment(line.key, { percent: event.target.value })}
              />
              <button
                type="button"
                className="button button--danger-text"
                aria-label={`刪除第 ${index + 1} 期${line.name}`}
                onClick={() => installmentRemoval.remove(line, line.name.trim() && `${line.name.trim()} ${line.percent}%`)}
              >
                ✕
              </button>
              <p className="agreement-line__amount muted">
                {line.percent || 0}% ＝ <Money amount={shown.installments[index].amount} />
              </p>
            </li>
          ))}
        </ul>
        <UndoNotice removal={installmentRemoval} />
        <div className="row" role="group" aria-label="付款期數" tabIndex={-1} {...field.control('installments')}>
          <span className={left === 0 ? 'muted' : 'text-warning'} role="status">
            {left === 0 ? '合計 100%' : `合計 ${100 - left}%，${left > 0 ? `還差 ${left}%` : `多了 ${-left}%`}`}
          </span>
          {draft.installments.length < maxInstallments && (
            <button type="button" className="button button--secondary button--small" onClick={() => change({ installments: [...draft.installments, newInstallment(left)] }, 'installments')}>
              加一期
            </button>
          )}
        </div>
        <ErrorText message={field.message('installments')} id={field.errorId('installments')} />
        {agreement.billedBefore > 0 && (
          <p className="notice">
            前一版已請款 {formatMoney(agreement.billedBefore)}，業主簽名後從第一期開始扣掉，不會重複請款。{agreement.billedBefore > shown.total && '新版總額比已請款的少，還沒收的請款會改小或撤回。'}
          </p>
        )}
        {(agreement.manualFees ?? []).length > 0 && (
          <p className="notice">
            帳務已有手動加的：{agreement.manualFees?.map((fee) => `${fee.name} ${formatMoney(fee.amount)}`).join('、')}。名稱和金額都跟某一期相同的會當成那一期，其他的照舊另外收。
          </p>
        )}

        <div className="agreement-deadline">
          <label className="field">
            <span>有效至（可不填）</span>
            <input
              className="input"
              type="date"
              min={today}
              max={addDays(today, maxQuoteValidDaysAway)}
              value={draft.validUntil}
              onChange={(event) => change({ validUntil: event.target.value }, 'validUntil')}
              {...field.control('validUntil')}
            />
          </label>
          <button type="button" className="button button--secondary" onClick={() => change({ validUntil: draft.validUntil ? '' : extendedValidUntil('', today) }, 'validUntil')}>
            {draft.validUntil ? '清除' : '設為 30 天'}
          </button>
        </div>
        <ErrorText message={field.message('validUntil')} id={field.errorId('validUntil')} />
        <p className="hint">過了這天業主就不能簽，延長後原本的連結可以再簽。</p>

        <label className="field">
          <span>備註與條款（業主會看到）</span>
          <textarea className="input" rows={6} maxLength={2000} value={draft.terms} onChange={(event) => change({ terms: event.target.value }, 'terms')} {...field.control('terms')} />
          <span className="hint">預設文字只是範例，不是法律文件，請改成你自己的做法。下一份會沿用這次的內容。</span>
        </label>
        <ErrorText message={field.message('terms')} id={field.errorId('terms')} />
        <ProposalDelete label="設計委託單" onDelete={remove} />
      </div>
      <StudioGateNotice gate={studioGate} />
      <ActionBar status={autosaveStatusText(saveState)} notice={<ErrorText message={error || saveError} />}>
        <span className="action-bar__total">
          {draft.taxRate > 0 ? '總計（含稅）' : '總計'}
          <Money amount={shown.total} />
        </span>
        <button type="button" className="button button--secondary" onClick={() => setPreview(!preview)}>
          {preview ? '編輯' : '預覽'}
        </button>
        <button type="button" className={`button ${shown.total > 0 ? 'button--primary' : 'button--secondary'}`} disabled={handling} aria-busy={handling} onClick={requestSend}>
          {handling ? '處理中…' : '傳給業主'}
        </button>
      </ActionBar>
    </>
  )
}

export default DesignAgreementEditor
