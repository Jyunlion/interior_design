import { useId, useState, type FormEvent } from 'react'
import { workloadApi } from '../../api/workload.ts'
import type { Workload } from '../../api/types.ts'
import { parseWholeNumber } from '../../lib/format.ts'
import { budgetFieldText, formatBudget, parseBudget } from '../../lib/intakeBudget.ts'
import { addMonths, basisLines, costOf, offerText, rowKey, splitChoices, splitText, suggestedStart, weeksFrom, weeksOf, type CostFrom, type NextCase, type WeeksFrom } from '../../lib/nextCase.ts'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import ErrorText from '../ErrorText.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import WanInput from '../WanInput.tsx'
import PlanBasis from './PlanBasis.tsx'

type FormProps = { workload: Workload; plan: NextCase | null; row: string | null; today: string; onApply: (plan: NextCase) => void }

type Fields = { row: string; total: string; startOn: string; weeks: string; weeksFrom: WeeksFrom; cost: string; costFrom: CostFrom; split: string }

const keptSplit = 'kept'

function fieldsFor(workload: Workload, key: string, today: string, before?: Fields): Fields {
  const { rows, habits } = workload
  const row = rows.find((candidate) => rowKey(candidate) === key)
  const weeks = row ? weeksOf(row, habits.weeks) : habits.weeks
  const cost = costOf(habits, row?.offer)
  return {
    row: row ? key : '',
    total: row?.offer ? budgetFieldText(row.offer.total) : (before?.total ?? ''),
    startOn: (row && suggestedStart(row, weeks, today)) ?? before?.startOn ?? addMonths(today, 1),
    weeks: String(weeks),
    weeksFrom: weeksFrom(habits, row),
    cost: String(cost.percent),
    costFrom: cost.from,
    split: splitChoices(habits, row?.offer)[0].key,
  }
}

function fieldsOf(plan: NextCase): Fields {
  return { row: plan.row ?? '', total: budgetFieldText(plan.total), startOn: plan.startOn, weeks: String(plan.weeks), weeksFrom: plan.sources.weeks, cost: String(plan.costPercent), costFrom: plan.sources.cost, split: keptSplit }
}

function NextCaseForm({ workload, plan, row, today, onApply }: FormProps) {
  const { rows, habits } = workload
  const [fields, setFields] = useState(() => (plan && row === null ? fieldsOf(plan) : fieldsFor(workload, row ?? '', today)))
  const invalid = useFieldError<'total' | 'startOn' | 'weeks' | 'cost'>()
  const offered = rows.filter(({ stage, offer }) => offer !== undefined || stage === 'lead' || stage === 'design')
  const chosen = offered.find((candidate) => rowKey(candidate) === fields.row)
  const choices = [...(plan && row === null ? [{ key: keptSplit, from: plan.sources.split, label: splitText(plan.installments), installments: plan.installments }] : []), ...splitChoices(habits, chosen?.offer)]
  const split = choices.find(({ key }) => key === fields.split) ?? choices[0]
  const sources = { cost: fields.costFrom, weeks: fields.weeksFrom, split: split.from }
  const basis = basisLines(habits, sources)
  const reading = formatBudget(parseBudget(fields.total) ?? 0)
  const totalId = useId()
  const totalControl = invalid.control('total')

  function edit(change: Partial<Fields>, field?: 'total' | 'startOn' | 'weeks' | 'cost') {
    setFields((current) => ({ ...current, ...change }))
    if (field) {
      invalid.clear(field)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const total = parseBudget(fields.total)
    const weeks = parseWholeNumber(fields.weeks)
    const cost = parseWholeNumber(fields.cost)
    if (total === null || total <= 0) {
      return invalid.fail('total', '請填這案的總價，例如 120 或 1,200,000')
    }
    if (fields.startOn < today) {
      return invalid.fail('startOn', fields.startOn === '' ? '請選開工日' : '請選今天或以後的日期')
    }
    if (weeks === null || weeks < 1 || weeks > 104) {
      return invalid.fail('weeks', '請填 1 到 104 週')
    }
    if (cost === null || cost < 1 || cost > 200) {
      return invalid.fail('cost', '請填 1 到 200')
    }
    onApply({
      name: chosen ? chosen.name || '未命名的新客' : '新案子',
      row: chosen ? rowKey(chosen) : null,
      caseId: chosen?.kind === 'case' ? chosen.id : null,
      total,
      startOn: fields.startOn,
      weeks,
      costPercent: cost,
      installments: split.installments,
      paid: { materialPermille: habits.materialPermille, crewPaid: habits.crewPaid, materialPaid: habits.materialPaid },
      sources,
      basis,
      notBefore: chosen ? suggestedStart(chosen, weeks, today) : null,
      finishMonth: chosen?.finishMonth ?? null,
      on: true,
    })
  }

  return (
    <form className="trial-sheet__form" noValidate onSubmit={submit}>
      {offered.length > 0 && (
        <label className="field">
          <span>哪一案</span>
          <select className="input" value={fields.row} onChange={(event) => setFields(fieldsFor(workload, event.target.value, today, fields))}>
            <option value="">還沒有名字，自己填</option>
            {offered.map((candidate) => (
              <option key={rowKey(candidate)} value={rowKey(candidate)}>
                {offerText(candidate)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="field">
        <label htmlFor={totalId}>總價</label>
        <span className="next-case-form__total">
          <WanInput {...totalControl} id={totalId} placeholder="例：120" value={fields.total} onChange={(total) => edit({ total }, 'total')} />
        </span>
        {reading && (
          <p className="hint" role="status">
            ＝ {reading}
          </p>
        )}
        <ErrorText id={invalid.errorId('total')} message={invalid.message('total')} />
      </div>
      <div className="next-case-form__pair">
        <label className="field">
          <span>開工日</span>
          <input {...invalid.control('startOn')} className="input" type="date" min={today} value={fields.startOn} onChange={(event) => edit({ startOn: event.target.value }, 'startOn')} />
        </label>
        <label className="field">
          <span>做幾週</span>
          <input {...invalid.control('weeks')} className="input" inputMode="numeric" value={fields.weeks} onChange={(event) => edit({ weeks: event.target.value, weeksFrom: 'typed' }, 'weeks')} />
        </label>
      </div>
      <ErrorText id={invalid.errorId('startOn')} message={invalid.message('startOn')} />
      <ErrorText id={invalid.errorId('weeks')} message={invalid.message('weeks')} />
      <div className="next-case-form__pair next-case-form__pair--split">
        <label className="field">
          <span>成本占總價 %</span>
          <input {...invalid.control('cost')} className="input" inputMode="numeric" value={fields.cost} onChange={(event) => edit({ cost: event.target.value, costFrom: 'typed' }, 'cost')} />
        </label>
        <label className="field">
          <span>分期</span>
          <select className="input" value={fields.split} onChange={(event) => edit({ split: event.target.value })}>
            {choices.map(({ key, label }) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ErrorText id={invalid.errorId('cost')} message={invalid.message('cost')} />
      <PlanBasis lines={basis} />
      <button type="submit" className="button button--primary button--block">
        {plan ? '套用' : '看撐不撐得住'}
      </button>
    </form>
  )
}

type Props = { plan: NextCase | null; row: string | null; today: string; onApply: (plan: NextCase) => void; onClose: () => void }

function NextCaseSheet({ plan, row, today, onApply, onClose }: Props) {
  const workload = useLoaded('workload', workloadApi.load)
  const sheet = useDialogKeys<HTMLDivElement>({ Escape: onClose })
  const title = '再接一案'
  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label={`關閉${title}`} onClick={onClose} />
      <div ref={sheet} className="sheet sheet--short trial-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">{title}</h2>
          <button type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        {workload.value ? (
          <NextCaseForm workload={workload.value} plan={plan} row={row} today={today} onApply={onApply} />
        ) : workload.phase === 'failed' ? (
          <LoadRetryNotice text={`舊案和洽談中的客人沒載入。${workload.error}`} onRetry={workload.reload} />
        ) : (
          <p className="muted">載入中…</p>
        )}
      </div>
    </>
  )
}

export default NextCaseSheet
