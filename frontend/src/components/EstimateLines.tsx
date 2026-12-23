import MoneyInput from './MoneyInput.tsx'
import UndoNotice from './UndoNotice.tsx'
import { useUndoableRemoval } from '../lib/useUndoableRemoval.ts'
import { useEffect, useState } from 'react'
import type { EstimateSuggestion } from '../api/types.ts'
import {
  basisText,
  lineWarning,
  maxEstimateNameLength,
  newEstimateLine,
  newLineProblem,
  settleAmount,
  suggestedLine,
  unusedExclusions,
  withSuggestedAmounts,
  type DraftEstimateLine,
  type EditedAmount,
  type EstimateField,
} from '../lib/estimates.ts'
import type { useFieldError } from '../lib/useFieldError.ts'
import ErrorText from './ErrorText.tsx'
import { useKeepTyping } from '../lib/unsavedEdits.ts'

const typingPause = 800

type Props = {
  lines: DraftEstimateLine[]
  hasArea: boolean
  suggestion: EstimateSuggestion | null
  field: ReturnType<typeof useFieldError<EstimateField>>
  edited: EditedAmount | null
  onEdited: (edited: EditedAmount | null) => void
  onChange: (lines: DraftEstimateLine[], removed?: string) => void
}

function EstimateLines({ lines, hasArea, suggestion, field, edited, onEdited, onChange }: Props) {
  const [newName, setNewName] = useState('')
  const { form } = useKeepTyping<HTMLDivElement>({ value: newName.trim(), what: `還沒加進概算的「${newName.trim()}」` })
  const removal = useUndoableRemoval(lines, (next) => onChange(next, lines.find((line) => !next.includes(line))?.name))
  const included = lines.filter((line) => line.included)
  const excluded = lines.filter((line) => !line.included)

  useEffect(() => {
    if (!edited?.typing) {
      return
    }
    const timer = setTimeout(() => onEdited({ key: edited.key, typing: false }), typingPause)
    return () => clearTimeout(timer)
  }, [edited, onEdited])

  function replace(changed: DraftEstimateLine) {
    field.clear(`line-${changed.key}`)
    onChange(lines.map((line) => (line.key === changed.key ? changed : line)))
  }

  function tidy(line: DraftEstimateLine, side: 'low' | 'high') {
    const settled = settleAmount(line, side)
    if (settled[side] !== line[side] || settled.kept[side] !== line.kept[side]) {
      onChange(lines.map((other) => (other.key === line.key ? settled : other)))
    }
  }

  function add(name: string, include: boolean) {
    const problem = newLineProblem(lines, name)
    if (problem) {
      field.fail('newLine', problem)
      return
    }
    field.clear('newLine')
    field.clear('lines')
    onChange([...lines, newEstimateLine(name, include)])
    setNewName('')
  }

  function warningOf(line: DraftEstimateLine): string {
    return field.message(`line-${line.key}`) || lineWarning(line, edited)
  }

  function amountInput(line: DraftEstimateLine, side: 'low' | 'high') {
    const name = `line-${line.key}` as const
    const warning = warningOf(line)
    return (
      <MoneyInput
        maxLength={13}
        aria-label={`${line.name}${side === 'low' ? '最低' : '最高'}金額`}
        placeholder={side === 'low' ? '最低' : '最高'}
        value={line[side]}
        onFocus={() => onEdited({ key: line.key, typing: false })}
        onChange={(text) => {
          onEdited({ key: line.key, typing: true })
          replace({ ...line, [side]: text, basis: 'manual' })
        }}
        onBlur={() => {
          onEdited(null)
          tidy(line, side)
        }}
        {...(side === 'low' ? field.control(name) : {})}
        {...(warning ? { 'aria-invalid': true, 'aria-describedby': field.errorId(name) } : {})}
      />
    )
  }

  return (
    <>
      <section className="stack" aria-labelledby="estimate-lines-title">
        <h2 id="estimate-lines-title">包含的項目（未稅）</h2>
        <ul className="estimate-lines" tabIndex={-1} {...field.control('lines')}>
          {included.map((line) => {
            const suggested = line.basis === 'manual' ? suggestedLine(suggestion, line.name) : undefined
            return (
              <li key={line.key} className="estimate-line">
                <div className="estimate-line__head">
                  <span>
                    <strong>{line.name}</strong> <span className="muted estimate-line__basis">{basisText(line, hasArea)}</span>
                  </span>
                  <button type="button" className="button button--quiet button--small" aria-label={`${line.name}改成不包含`} onClick={() => replace({ ...line, included: false })}>
                    不包含
                  </button>
                </div>
                <div className="estimate-line__amounts">
                  {amountInput(line, 'low')}
                  <span aria-hidden="true">～</span>
                  {amountInput(line, 'high')}
                </div>
                {suggested && suggested.low > 0 && (
                  <button type="button" className="button button--quiet button--small" onClick={() => replace(withSuggestedAmounts(line, suggestion))}>
                    改回{suggested.basis === 'cases' ? '舊案' : '上次'}的 {suggested.low.toLocaleString('en-US')}～{suggested.high.toLocaleString('en-US')}
                  </button>
                )}
                <ErrorText message={warningOf(line)} id={field.errorId(`line-${line.key}`)} />
              </li>
            )
          })}
        </ul>
        {included.length === 0 && <p className="empty">還沒有包含的項目，從下面加。</p>}
        <ErrorText message={field.message('lines')} id={field.errorId('lines')} />
      </section>
      <section className="stack" aria-labelledby="estimate-excluded-lines-title">
        <h2 id="estimate-excluded-lines-title">不包含（會列給業主看）</h2>
        {excluded.length > 0 && (
          <ul className="group">
            {excluded.map((line) => (
              <li key={line.key} className="group__item estimate-excluded-line">
                <span className="group__main">{line.name}</span>
                <button type="button" className="button button--quiet button--small" aria-label={`${line.name}改成包含`} onClick={() => replace({ ...line, included: true })}>
                  改成包含
                </button>
                <button type="button" className="button button--danger-text button--small" aria-label={`刪除${line.name}`} onClick={() => removal.remove(line, line.name)}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
        <UndoNotice removal={removal} />
        <div className="chip-row" role="group" aria-label="加不包含的項目">
          {unusedExclusions(lines).map((name) => (
            <button key={name} type="button" className="chip-link" onClick={() => add(name, false)}>
              ＋ {name}
            </button>
          ))}
        </div>
      </section>
      <div ref={form} className="stack">
        <label className="field">
          <span>加其他項目</span>
          <input
            className="input"
            maxLength={maxEstimateNameLength}
            placeholder="例：鋁窗"
            value={newName}
            onChange={(event) => {
              setNewName(event.target.value)
              field.clear('newLine')
            }}
            {...field.control('newLine')}
          />
        </label>
        <ErrorText message={field.message('newLine')} id={field.errorId('newLine')} />
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary button--small" onClick={() => add(newName, true)}>
            加到包含
          </button>
          <button type="button" className="button button--secondary button--small" onClick={() => add(newName, false)}>
            加到不包含
          </button>
        </div>
      </div>
    </>
  )
}

export default EstimateLines
