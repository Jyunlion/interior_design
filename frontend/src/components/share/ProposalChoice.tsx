import type { ProposalOption } from '../../api/types.ts'
import { askAgainLabel, changeReasons, maxReplyComment, noneFits, noneFitsLabel } from '../../lib/proposals.ts'
import type { useFieldError } from '../../lib/useFieldError.ts'
import ErrorText from '../ErrorText.tsx'
import FamilyNames from '../FamilyNames.tsx'

export type ProposalAnswer = { optionId: number; reasons: string[]; comment: string }

export type ProposalField = 'option' | 'change'

type Props = {
  options: ProposalOption[]
  answer: ProposalAnswer
  marked: string
  likedBy?: (optionId: number) => string
  field: ReturnType<typeof useFieldError<ProposalField>>
  onChange: (change: Partial<ProposalAnswer>) => void
}

function toggled(reasons: string[], reason: string): string[] {
  return reasons.includes(reason) ? reasons.filter((other) => other !== reason) : [...reasons, reason]
}

function ProposalChoice({ options, answer, marked, likedBy, field, onChange }: Props) {
  const single = options.length === 1
  const asking = answer.optionId === noneFits
  const choices = [...options.map(({ id, name }) => ({ id, label: single ? '可以，照這個方向' : name })), { id: noneFits, label: single ? askAgainLabel : noneFitsLabel }]
  return (
    <div className="card stack">
      <fieldset className="selection-choice stack" {...field.control('option')} tabIndex={-1}>
        <legend className="group__title">{single ? '這個方向可以嗎？' : '您喜歡哪一個方案？'}</legend>
        {choices.map(({ id, label }) => (
          <label key={id} className={`selection-option${answer.optionId === id ? ' selection-option--picked' : ''}`}>
            <span className="checkbox">
              <input
                type="radio"
                name="proposal-option"
                checked={answer.optionId === id}
                onChange={() => {
                  onChange({ optionId: id })
                  field.clear('option')
                }}
              />
              <strong>{label}</strong>
            </span>
            <FamilyNames text={likedBy?.(id) ?? ''} />
          </label>
        ))}
        <ErrorText message={field.message('option')} id={field.errorId('option')} />
      </fieldset>
      {asking && (
        <fieldset className="selection-choice stack" {...field.control('change')} tabIndex={-1}>
          <legend className="group__title">想調整哪裡？（可以多選）</legend>
          <div className="chip-row">
            {changeReasons.map((reason) => (
              <button
                key={reason}
                type="button"
                className={`chip-link${answer.reasons.includes(reason) ? ' chip-link--active' : ''}`}
                aria-pressed={answer.reasons.includes(reason)}
                onClick={() => {
                  onChange({ reasons: toggled(answer.reasons, reason) })
                  field.clear('change')
                }}
              >
                {reason}
              </button>
            ))}
          </div>
          <ErrorText message={field.message('change')} id={field.errorId('change')} />
        </fieldset>
      )}
      {marked && <p className="muted">照片：{marked}</p>}
      <label className="field">
        <span>想跟設計師說的話（選填）</span>
        <textarea
          className="input"
          rows={3}
          maxLength={maxReplyComment}
          value={answer.comment}
          placeholder="例：沙發想再淺一點，不要太多黑色"
          onChange={(event) => {
            onChange({ comment: event.target.value })
            field.clear('change')
          }}
        />
      </label>
    </div>
  )
}

export default ProposalChoice
