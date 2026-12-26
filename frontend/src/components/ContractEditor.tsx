import { useCallback, useRef, useState } from 'react'
import { contractsApi } from '../api/contracts.ts'
import type { ConstructionContract } from '../api/types.ts'
import { autosaveStatusText } from '../lib/autosave.ts'
import {
  clauseBodyLimit,
  clauseTitleLimit,
  contractProblem,
  delayPenalty,
  maxClauses,
  newClause,
  toContractDraft,
  toContractInput,
  type ContractDraft,
  type ContractField,
  type ContractNumber,
  type DraftClause,
} from '../lib/contracts.ts'
import { revealField } from '../lib/reveal.ts'
import { useAutosave } from '../lib/useAutosave.ts'
import { useFieldError } from '../lib/useFieldError.ts'
import { useUndoableRemoval } from '../lib/useUndoableRemoval.ts'
import ActionBar from './ActionBar.tsx'
import ContractChecks from './ContractChecks.tsx'
import ContractSheet, { ContractKeyFacts } from './ContractSheet.tsx'
import ErrorText from './ErrorText.tsx'
import Money from './Money.tsx'
import ProposalDelete from './ProposalDelete.tsx'
import UndoNotice from './UndoNotice.tsx'
import { errorMessage } from '../api/request.ts'

type Props = {
  contract: ConstructionContract
  onSent: (contract: ConstructionContract) => void
  onDeleted: () => void
}

function ContractEditor({ contract, onSent, onDeleted }: Props) {
  const { facts } = contract
  const [draft, setDraft] = useState(() => toContractDraft(contract))
  const [edits, setEdits] = useState(0)
  const [preview, setPreview] = useState(false)
  const [opened, setOpened] = useState<ReadonlySet<number>>(new Set())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const field = useFieldError<ContractField>()
  const addressInput = useRef<HTMLTextAreaElement>(null)

  const save = useCallback((value: ContractDraft) => contractsApi.update(contract.id, toContractInput(value)), [contract.id])
  const { flush, stop, saveState, saveError } = useAutosave(save, draft, edits)

  const input = toContractInput(draft)
  const penalty = delayPenalty(input, facts.total)

  function change(update: Partial<ContractDraft>, ...fixed: ContractField[]) {
    setDraft((current) => ({ ...current, ...update }))
    setEdits((count) => count + 1)
    setError('')
    fixed.forEach(field.clear)
  }

  function changeClause(key: number, update: Partial<DraftClause>) {
    change({ clauses: draft.clauses.map((clause) => (clause.key === key ? { ...clause, ...update } : clause)) }, `clause-${key}`)
  }

  function toggleClause(key: number, open: boolean) {
    setOpened((current) => new Set(open ? [...current, key] : [...current].filter((other) => other !== key)))
  }

  function addClause() {
    const clause = newClause()
    toggleClause(clause.key, true)
    change({ clauses: [...draft.clauses, clause] }, 'clauses')
  }

  const removal = useUndoableRemoval(draft.clauses, (clauses) => change({ clauses }, 'clauses'))

  function numberField(name: ContractNumber, label: string, decimal = false) {
    return (
      <div className="stack">
        <label className="field">
          <span>{label}</span>
          <input
            className="input"
            inputMode={decimal ? 'decimal' : 'numeric'}
            maxLength={5}
            value={draft[name]}
            onChange={(event) => change({ [name]: event.target.value }, name)}
            {...field.control(name)}
          />
        </label>
        <ErrorText message={field.message(name)} id={field.errorId(name)} />
      </div>
    )
  }

  async function send() {
    const problem = contractProblem(draft)
    if (problem) {
      setPreview(false)
      const broken = draft.clauses.find((clause) => problem.field === `clause-${clause.key}`)
      if (broken) {
        toggleClause(broken.key, true)
      }
      field.fail(problem.field, problem.message)
      return
    }
    setBusy(true)
    try {
      if (await flush()) {
        onSent(await contractsApi.send(contract.id))
      }
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    stop()
    await contractsApi.remove(contract.id)
    onDeleted()
  }

  return (
    <>
      {preview && <ContractSheet contract={{ ...contract, ...input }} />}
      <div className="stack" hidden={preview}>
        <ContractChecks caseId={contract.caseId} input={input} facts={facts} onClientAddress={() => revealField(addressInput.current)} />
        <ContractKeyFacts facts={facts} terms={input} />

        <h2>約定的數字</h2>
        <div className="grid-2">
          {numberField('reviewDays', '審閱期（天）')}
          {numberField('payDays', '請款後幾天內付款')}
          {numberField('delayPerMille', '每晚一天罰總價的千分之', true)}
          {numberField('delayCapPercent', '違約金上限（總價的 %）')}
        </div>
        {penalty && (
          <p className="hint">
            每晚一天 <Money amount={penalty.perDay} />，最多 <Money amount={penalty.cap} />。業主晚付款也一樣算。
          </p>
        )}

        <label className="field">
          <span>業主通訊地址</span>
          <textarea ref={addressInput} className="input" rows={2} maxLength={200} value={draft.clientAddress} onChange={(event) => change({ clientAddress: event.target.value })} />
        </label>
        {facts.siteAddress && !draft.clientAddress.trim() && (
          <button type="button" className="button button--secondary button--small" onClick={() => change({ clientAddress: facts.siteAddress })}>
            和施工地址相同
          </button>
        )}

        <h2>條款</h2>
        <p className="hint">預設條款是範例，不是法律意見。你改過的內容，下一份合約會沿用。</p>
        <div className="stack">
          {draft.clauses.map((clause, index) => (
            <details key={clause.key} className="card contract-clause" open={opened.has(clause.key)} onToggle={(event) => toggleClause(clause.key, event.currentTarget.open)}>
              <summary>
                第 {index + 1} 條 {clause.title}
              </summary>
              <div className="stack contract-clause__edit">
                <input
                  className="input"
                  aria-label={`第 ${index + 1} 條標題`}
                  maxLength={clauseTitleLimit}
                  placeholder="標題"
                  value={clause.title}
                  onChange={(event) => changeClause(clause.key, { title: event.target.value })}
                  {...field.control(`clause-${clause.key}`)}
                />
                <textarea
                  className="input"
                  aria-label={`第 ${index + 1} 條內容`}
                  rows={6}
                  maxLength={clauseBodyLimit}
                  placeholder="內容"
                  value={clause.body}
                  onChange={(event) => changeClause(clause.key, { body: event.target.value })}
                />
                <ErrorText message={field.message(`clause-${clause.key}`)} id={field.errorId(`clause-${clause.key}`)} />
                <button type="button" className="button button--danger-text button--small" aria-label={`刪除第 ${index + 1} 條${clause.title}`} onClick={() => removal.remove(clause, clause.title.trim())}>
                  刪除這一條
                </button>
              </div>
            </details>
          ))}
          <UndoNotice removal={removal} />
        </div>
        <ErrorText message={field.message('clauses')} id={field.errorId('clauses')} />
        {draft.clauses.length < maxClauses && (
          <button type="button" className="button button--secondary" onClick={addClause} {...field.control('clauses')}>
            加一條
          </button>
        )}
        <ProposalDelete label="工程合約書" onDelete={remove} />
      </div>
      <ActionBar status={autosaveStatusText(saveState)} notice={<ErrorText message={error || saveError} />}>
        <button type="button" className="button button--secondary" onClick={() => setPreview(!preview)}>
          {preview ? '編輯' : '預覽'}
        </button>
        <button type="button" className="button button--primary" disabled={busy} aria-busy={busy} onClick={() => void send()}>
          {busy ? '處理中…' : '傳給業主'}
        </button>
      </ActionBar>
    </>
  )
}

export default ContractEditor
