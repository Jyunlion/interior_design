import type { ReactNode } from 'react'
import type { ClientItemPlan, ClientItemVoltage } from '../api/types.ts'
import { asksVoltage, maxBrandModel, planLabels, sideLabels, sizeSides, voltageLabels } from '../lib/itemSizes.ts'
import type { SizeForm, SizeQuestion } from './useSizeDraft.ts'
import '../styles/item-sizes.css'

type ChoiceProps<T extends string> = { label: string; options: Record<T, string>; value: T | ''; onChoose: (value: T | '') => void }

function Choice<T extends string>({ label, options, value, onChoose }: ChoiceProps<T>) {
  return (
    <div className="size-choice" role="group" aria-label={label}>
      <span className="size-choice__label">{label}</span>
      <div className="segmented">
        {(Object.entries(options) as [T, string][]).map(([key, text]) => (
          <button
            key={key}
            type="button"
            aria-pressed={value === key}
            className={`segmented__option${value === key ? ' segmented__option--active' : ''}`}
            onClick={() => onChoose(value === key ? '' : key)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  )
}

function Question({ question: { side, typed, reading }, form }: { question: SizeQuestion; form: SizeForm }) {
  const { suggestion, unusable } = reading
  return (
    <div className="notice notice--warning size-question" role="alert">
      <p>
        {sideLabels[side]}寫 {typed.trim()}：{reading.doubt}
      </p>
      {(suggestion !== undefined || !unusable) && (
        <div className="size-question__actions">
          {suggestion !== undefined && (
            <button type="button" className="button button--primary button--small" onClick={() => form.change({ [side]: String(suggestion) })}>
              改成 {suggestion} 公分
            </button>
          )}
          {!unusable && (
            <button type="button" className="button button--secondary button--small" onClick={() => form.accept(side)}>
              沒錯，就是 {typed.trim()} 公分
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function ItemSizeFields({ name, form, children }: { name: string; form: SizeForm; children?: ReactNode }) {
  const { draft, questions, change } = form
  return (
    <>
      <Choice<Exclude<ClientItemPlan, ''>> label="沿用或新買" options={planLabels} value={draft.plan} onChoose={(plan) => change({ plan })} />
      <fieldset className="size-sides">
        <legend>尺寸（公分，量最外側）</legend>
        {sizeSides.map((side) => (
          <label key={side} className="field">
            <span>{sideLabels[side]}</span>
            <input
              ref={form.fieldRef(side)}
              className="input"
              inputMode="decimal"
              autoComplete="off"
              maxLength={12}
              value={draft[side]}
              aria-invalid={questions.some((question) => question.side === side) || undefined}
              onChange={(e) => change({ [side]: e.target.value })}
              onBlur={() => form.leave(side)}
            />
          </label>
        ))}
      </fieldset>
      {questions.map((question) => (
        <Question key={question.side} question={question} form={form} />
      ))}
      {asksVoltage(name) && (
        <Choice<Exclude<ClientItemVoltage, ''>> label="電壓（選填）" options={voltageLabels} value={draft.voltage} onChoose={(voltage) => change({ voltage })} />
      )}
      <label className="field">
        <span>品牌、型號（選填）</span>
        <input className="input" value={draft.brandModel} maxLength={maxBrandModel} placeholder="例：國際牌 NR-D611" onChange={(e) => change({ brandModel: e.target.value })} />
      </label>
      {children}
    </>
  )
}

export default ItemSizeFields
