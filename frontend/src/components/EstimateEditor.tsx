import { useCallback, useEffect, useRef, useState } from 'react'
import type { Estimate, EstimateSuggestion } from '../api/types.ts'
import { autosaveStatusText } from '../lib/autosave.ts'
import { houseTypeLabel, houseTypes } from '../lib/clientIntakes.ts'
import {
  applySuggestion,
  areaMilliOf,
  blankLines,
  clientEstimate,
  estimateLevels,
  estimateProblem,
  firstLineProblem,
  leftOutText,
  maxEstimateTextLength,
  sourceText,
  toEstimateDraft,
  toEstimateInput,
  unusableLines,
  withoutBlankLines,
  withoutUnreadable,
  type EditedAmount,
  type EstimateDraft,
  type EstimateField,
} from '../lib/estimates.ts'
import { BUSINESS_TAX_PERCENT } from '../lib/tax.ts'
import { useAutosave } from '../lib/useAutosave.ts'
import { useFieldError } from '../lib/useFieldError.ts'
import { useStudioGate } from '../lib/useStudioGate.ts'
import ActionBar from './ActionBar.tsx'
import BlankEstimateNotice from './BlankEstimateNotice.tsx'
import ErrorText from './ErrorText.tsx'
import EstimateBudget from './EstimateBudget.tsx'
import EstimateLines from './EstimateLines.tsx'
import EstimateSheet from './EstimateSheet.tsx'
import HelpFold from './HelpFold.tsx'
import ProposalDelete from './ProposalDelete.tsx'
import StudioGateNotice from './StudioGateNotice.tsx'
import '../styles/estimate.css'
import { estimatesApi } from '../api/estimates.ts'
import { errorMessage } from '../api/request.ts'

const suggestDelay = 400

type Props = { estimate: Estimate; budget: number; budgetText: string; onSent: (estimate: Estimate) => void; onDeleted: () => void }

function EstimateEditor({ estimate, budget, budgetText, onSent, onDeleted }: Props) {
  const [draft, setDraft] = useState(() => toEstimateDraft(estimate))
  const [edits, setEdits] = useState(0)
  const [preview, setPreview] = useState(false)
  const [suggestion, setSuggestion] = useState<EstimateSuggestion | null>(null)
  const [basisChanged, setBasisChanged] = useState(false)
  const [edited, setEdited] = useState<EditedAmount | null>(null)
  const [askBlank, setAskBlank] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const latestSuggestion = useRef<EstimateSuggestion | null>(null)
  const removed = useRef<string[]>([])
  const field = useFieldError<EstimateField>()
  const studioGate = useStudioGate('contact')

  const save = useCallback((value: EstimateDraft) => estimatesApi.update(estimate.id, toEstimateInput(value)), [estimate.id])
  const { flush, stop, saveState, saveError } = useAutosave(save, draft, edits)

  const areaMilli = areaMilliOf(draft.area)
  const { houseType, level } = draft

  useEffect(() => {
    if (areaMilli === null) {
      return
    }
    let active = true
    const timer = setTimeout(
      () => {
        estimatesApi
          .suggest(estimate.caseId, { areaMilli, houseType, level })
          .then((next) => {
            if (!active) {
              return
            }
            if (basisChanged) {
              const previous = latestSuggestion.current
              setDraft((current) => applySuggestion(current, next, previous, removed.current))
              setEdits((count) => count + 1)
            }
            latestSuggestion.current = next
            setSuggestion(next)
          })
          .catch((failure) => active && setError(errorMessage(failure)))
      },
      basisChanged ? suggestDelay : 0,
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [estimate.caseId, areaMilli, houseType, level, basisChanged])

  function change(update: Partial<EstimateDraft>, ...fixed: EstimateField[]) {
    setDraft((current) => ({ ...current, ...update }))
    setEdits((count) => count + 1)
    setError('')
    setAskBlank(false)
    fixed.forEach(field.clear)
  }

  function changeBasis(update: Partial<Pick<EstimateDraft, 'area' | 'houseType' | 'level'>>, ...fixed: EstimateField[]) {
    setBasisChanged(true)
    change(update, ...fixed)
  }

  async function send() {
    setBusy(true)
    try {
      if (await flush()) {
        onSent(await estimatesApi.send(estimate.id))
      }
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function requestSend() {
    const blank = blankLines(draft.lines)
    const problem = estimateProblem({ ...draft, lines: withoutBlankLines(draft.lines) })
    if (problem) {
      setPreview(false)
      field.fail(problem.field, problem.field === 'lines' && blank.length > 0 ? '先填金額，至少要有一個包含的項目' : problem.message)
      return
    }
    if (blank.length > 0) {
      setAskBlank(true)
      return
    }
    studioGate.guard(() => void send())
  }

  function togglePreview() {
    const problem = preview ? null : firstLineProblem(unusableLines(draft.lines))
    if (problem) {
      field.fail(problem.field, problem.message)
      return
    }
    setPreview(!preview)
  }

  async function remove() {
    stop()
    await estimatesApi.remove(estimate.id)
    onDeleted()
  }

  const shown = clientEstimate(toEstimateInput(withoutUnreadable(draft)))
  const leftOut = leftOutText(draft.lines, edited)
  const unpriced = draft.lines.every((line) => !line.low.trim() && !line.high.trim())
  const asking = !(areaMilli && houseType) && unpriced
  const hasAmount = shown.total.high > 0
  const hasManual = draft.lines.some((line) => line.included && line.basis === 'manual')

  return (
    <>
      {preview && <EstimateSheet estimate={shown} />}
      <div className="stack" hidden={preview}>
        <label className="field">
          <span>坪數</span>
          <input className="input" inputMode="decimal" maxLength={9} placeholder="例：28.5" value={draft.area} onChange={(event) => changeBasis({ area: event.target.value }, 'area')} {...field.control('area')} />
        </label>
        <ErrorText message={field.message('area')} id={field.errorId('area')} />
        <div className="estimate-choice">
          <span id="estimate-house-type">屋況</span>
          <div className="segmented" role="group" aria-labelledby="estimate-house-type" tabIndex={-1} {...field.control('houseType')}>
            {houseTypes.map((option) => (
              <button
                key={option.key}
                type="button"
                aria-pressed={houseType === option.key}
                className={`segmented__option${houseType === option.key ? ' segmented__option--active' : ''}`}
                onClick={() => changeBasis({ houseType: option.key }, 'houseType')}
              >
                {option.label}
              </button>
            ))}
          </div>
          <ErrorText message={field.message('houseType')} id={field.errorId('houseType')} />
        </div>
        <div className="estimate-choice">
          <span id="estimate-level">等級</span>
          <div className="segmented" role="group" aria-labelledby="estimate-level">
            {estimateLevels.map((option) => (
              <button
                key={option.key}
                type="button"
                aria-pressed={level === option.key}
                className={`segmented__option${level === option.key ? ' segmented__option--active' : ''}`}
                onClick={() => changeBasis({ level: option.key })}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div className="stack" hidden={asking}>
          <EstimateBudget total={shown.total} taxRate={draft.taxRate} budget={budget} budgetText={budgetText} />
          {suggestion && <p className="hint">{sourceText(suggestion.source, houseTypeLabel(houseType))}</p>}
          {basisChanged && hasManual && <p className="notice">自己填的金額不會跟著坪數、屋況或等級改，請再看一次。</p>}
          <HelpFold topic="建議金額怎麼算">
            每個舊案的每個工種都換算成一坪多少錢（未稅，折讓按比例攤進各工種，不扣設計費折抵），再乘上這次的坪數。「基本」取舊案中比較便宜的一半，「中等」取中間的一半，「講究」取比較貴的一半。最低往下、最高往上取整數。
          </HelpFold>
          <EstimateLines
            lines={draft.lines}
            hasArea={Boolean(areaMilli)}
            suggestion={suggestion}
            field={field}
            edited={edited}
            onEdited={setEdited}
            onChange={(lines, removedName) => {
              if (removedName) {
                removed.current = [...removed.current, removedName]
              }
              change({ lines }, 'lines')
            }}
          />
          <label className="checkbox">
            <input type="checkbox" checked={draft.taxRate > 0} onChange={(event) => change({ taxRate: event.target.checked ? BUSINESS_TAX_PERCENT : 0 })} />
            <span>加 {BUSINESS_TAX_PERCENT}% 營業稅（開發票）</span>
          </label>
          <h2>什麼會讓費用改變</h2>
          <label className="field">
            <span>會變多（一行一點）</span>
            <textarea className="input" rows={4} maxLength={maxEstimateTextLength} value={draft.raises} onChange={(event) => change({ raises: event.target.value })} />
          </label>
          <label className="field">
            <span>會變少（一行一點）</span>
            <textarea className="input" rows={3} maxLength={maxEstimateTextLength} value={draft.lowers} onChange={(event) => change({ lowers: event.target.value })} />
          </label>
        </div>
        <ProposalDelete label="概算" onDelete={remove} />
      </div>
      <StudioGateNotice gate={studioGate} />
      {askBlank && (
        <BlankEstimateNotice
          names={blankLines(draft.lines).map((line) => line.name)}
          onRemove={() => {
            removed.current = [...removed.current, ...blankLines(draft.lines).map((line) => line.name)]
            change({ lines: withoutBlankLines(draft.lines) })
          }}
          onBack={() => {
            setAskBlank(false)
            setPreview(false)
            const [first] = blankLines(draft.lines)
            field.fail(`line-${first.key}`, `「${first.name}」要填最低和最高金額`)
          }}
        />
      )}
      <ActionBar status={autosaveStatusText(saveState)} notice={
          <>
            <ErrorText message={error || saveError} />
            {leftOut && <p className="action-bar__status action-bar__status--due">{leftOut}</p>}
          </>
        }>
        {!unpriced && (
          <span className="action-bar__total estimate-bar">
            概算{draft.taxRate > 0 ? '（含稅）' : '（未稅）'}
            <span className="money">{shown.total.low.toLocaleString('en-US')}</span>
            <span className="money">～{shown.total.high.toLocaleString('en-US')}</span>
          </span>
        )}
        <button type="button" className="button button--secondary" onClick={togglePreview}>
          {preview ? '編輯' : '預覽'}
        </button>
        <button type="button" className={`button ${hasAmount ? 'button--primary' : 'button--secondary'}`} disabled={busy || studioGate.checking} aria-busy={busy || studioGate.checking} onClick={requestSend}>
          {busy || studioGate.checking ? '處理中…' : '傳給業主'}
        </button>
      </ActionBar>
    </>
  )
}

export default EstimateEditor
