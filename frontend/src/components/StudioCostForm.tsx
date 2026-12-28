import { useState } from 'react'
import type { StudioCost, StudioCosts } from '../api/types.ts'
import { costIntervals, parseCostDraft, type StudioCostDraft, type StudioCostField } from '../lib/studioCosts.ts'
import { useFieldError } from '../lib/useFieldError.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import ActionBar from './ActionBar.tsx'
import ErrorText from './ErrorText.tsx'
import MoneyField from './MoneyField.tsx'
import MoneyReading from './MoneyReading.tsx'
import { reportsApi } from '../api/reports.ts'
import { errorMessage } from '../api/request.ts'

const days = Array.from({ length: 31 }, (_, index) => index + 1)

export type EditedCost = { cost: StudioCost | null; draft: StudioCostDraft }

type Props = { edited: EditedCost; today: string; onSaved: (costs: StudioCosts) => void; onCancel: () => void }

function StudioCostForm({ edited, today, onSaved, onCancel }: Props) {
  const { cost } = edited
  const [draft, setDraft] = useState(edited.draft)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fields = useFieldError<StudioCostField>()
  const once = draft.everyMonths === 0
  const earliest = cost?.keepsPast ? today.slice(0, 7) : ''
  const { ref: amountRef, ...amountControl } = fields.control('amount')

  function update(patch: Partial<StudioCostDraft>, field?: StudioCostField) {
    setDraft((current) => ({ ...current, ...patch }))
    if (field) {
      fields.clear(field)
    }
  }

  async function store(): Promise<boolean> {
    const parsed = parseCostDraft(draft, earliest)
    if ('error' in parsed) {
      fields.fail(parsed.field, parsed.error)
      return false
    }
    setBusy(true)
    try {
      onSaved(cost ? await reportsApi.updateStudioCost(cost.id, parsed.input) : await reportsApi.createStudioCost(parsed.input))
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const { form, submit } = useKeepTyping({ value: draft, what: draft.name.trim() || '工作室開銷', save: store })
  const title = `${cost ? '編輯' : '新增'}${once ? '單次' : '固定'}開銷`

  return (
    <form ref={form} className="card stack studio-cost-form" onSubmit={submit} aria-label={title} noValidate>
      <h2 className="section-title">{title}</h2>
      <label className="field">
        <span>名稱</span>
        <input
          className="input"
          value={draft.name}
          maxLength={40}
          placeholder={once ? '例：買電腦、印名片' : '例：房租'}
          autoFocus={draft.name === ''}
          onChange={(e) => update({ name: e.target.value }, 'name')}
          {...fields.control('name')}
        />
        <ErrorText id={fields.errorId('name')} message={fields.message('name')} />
      </label>
      <MoneyField
        label={once ? '金額（NT$）' : '每次金額（NT$）'}
        value={draft.amount}
        onChange={(amount) => update({ amount }, 'amount')}
        inputRef={amountRef}
        autoFocus={draft.name !== '' && cost === null}
        {...amountControl}
      >
        <MoneyReading text={draft.amount} explained={fields.message('amount') !== ''} />
        <ErrorText id={fields.errorId('amount')} message={fields.message('amount')} />
      </MoneyField>
      {once ? (
        <label className="field">
          <span>日期</span>
          <input
            className="input"
            type="date"
            value={draft.day && `${draft.fromMonth}-${draft.day}`}
            onChange={(e) => update({ fromMonth: e.target.value.slice(0, 7), day: e.target.value.slice(8) }, 'day')}
            {...fields.control('day')}
          />
          <ErrorText id={fields.errorId('day')} message={fields.message('day')} />
        </label>
      ) : (
        <>
          <fieldset className="field">
            <legend>多久付一次</legend>
            <div className="segmented segmented--4">
              {costIntervals.map(({ months, label }) => (
                <button key={months} type="button" className={`segmented__option${draft.everyMonths === months ? ' segmented__option--active' : ''}`} aria-pressed={draft.everyMonths === months} onClick={() => update({ everyMonths: months })}>
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="grid-2">
            <label className="field">
              <span>幾號付</span>
              <select className="input" value={draft.day} onChange={(e) => update({ day: e.target.value }, 'day')} {...fields.control('day')}>
                <option value="">選日期</option>
                {days.map((day) => (
                  <option key={day} value={day}>
                    {day === 31 ? '31 日（月底）' : `${day} 日`}
                  </option>
                ))}
              </select>
              <ErrorText id={fields.errorId('day')} message={fields.message('day')} />
            </label>
            <label className="field">
              <span>{cost?.keepsPast ? '從哪個月起改' : draft.everyMonths === 1 ? '從哪個月起' : '第一次是哪個月'}</span>
              <input className="input" type="month" min={earliest || undefined} value={draft.fromMonth} onChange={(e) => update({ fromMonth: e.target.value }, 'fromMonth')} {...fields.control('fromMonth')} />
              <ErrorText id={fields.errorId('fromMonth')} message={fields.message('fromMonth')} />
            </label>
          </div>
          {Number(draft.day) > 28 && <p className="hint">沒有 {draft.day} 日的月份，算在最後一天。</p>}
          {cost?.keepsPast && <p className="hint">在那之前的月份不變。</p>}
          <label className="field">
            <span>付到哪個月（選填）</span>
            <input className="input" type="month" min={draft.fromMonth || undefined} value={draft.lastMonth} onChange={(e) => update({ lastMonth: e.target.value }, 'lastMonth')} {...fields.control('lastMonth')} />
            <ErrorText id={fields.errorId('lastMonth')} message={fields.message('lastMonth')} />
          </label>
        </>
      )}
      <ErrorText message={error} reveal />
      <ActionBar>
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          儲存
        </button>
      </ActionBar>
    </form>
  )
}

export default StudioCostForm
