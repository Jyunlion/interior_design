import type { useFieldError } from '../lib/useFieldError.ts'
import { clauseBodyLimit, clauseTitleLimit, type ContractField, type DraftClause } from '../lib/contracts.ts'
import { clauseTextId } from '../lib/contractChecks.ts'
import ErrorText from './ErrorText.tsx'

type Props = {
  clause: DraftClause
  number: number
  editing: boolean
  field: ReturnType<typeof useFieldError<ContractField>>
  onEdit: (editing: boolean) => void
  onChange: (update: Partial<DraftClause>) => void
  onRemove: () => void
}

function ContractClause({ clause, number, editing, field, onEdit, onChange, onRemove }: Props) {
  const name = `clause-${clause.key}` as const
  const unfinished = !clause.title.trim() || !clause.body.trim()
  return (
    <section className="card contract-clause" aria-labelledby={`contract-${name}`}>
      <div className="contract-clause__head">
        <h3 id={`contract-${name}`}>
          第 {number} 條 {clause.title}
        </h3>
        <button type="button" className="button button--quiet button--small" aria-label={editing ? `改好第 ${number} 條` : `改第 ${number} 條${clause.title}`} onClick={() => onEdit(!editing)}>
          {editing ? '改好' : '改'}
        </button>
      </div>
      {editing ? (
        <div className="stack contract-clause__edit">
          <input
            className="input"
            aria-label={`第 ${number} 條標題`}
            maxLength={clauseTitleLimit}
            placeholder="標題"
            value={clause.title}
            onChange={(event) => onChange({ title: event.target.value })}
            {...field.control(name)}
          />
          <textarea
            id={clauseTextId(clause.key)}
            className="input contract-clause__text"
            aria-label={`第 ${number} 條內容`}
            rows={6}
            maxLength={clauseBodyLimit}
            placeholder="內容"
            value={clause.body}
            onChange={(event) => onChange({ body: event.target.value })}
          />
          <ErrorText message={field.message(name)} id={field.errorId(name)} />
          <button type="button" className="button button--danger-text button--small" aria-label={`刪除第 ${number} 條${clause.title}`} onClick={onRemove}>
            刪除這一條
          </button>
        </div>
      ) : (
        <div className="contract-clause__body">
          {clause.body}
          {unfinished && (
            <button type="button" className="contract-blank contract-blank--required" onClick={() => onEdit(true)}>
              先填第 {number} 條的標題和內容
            </button>
          )}
        </div>
      )}
    </section>
  )
}

export default ContractClause
