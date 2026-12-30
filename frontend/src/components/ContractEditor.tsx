import { useCallback, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { contractsApi } from '../api/contracts.ts'
import type { ConstructionContract } from '../api/types.ts'
import { autosaveStatusText } from '../lib/autosave.ts'
import { blankId, clauseTextId, contractBlanks, type BlankSlot } from '../lib/contractChecks.ts'
import {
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
import ContractBlankField from './ContractBlankField.tsx'
import ContractClause from './ContractClause.tsx'
import ContractSheet, { type ContractDraftSlots } from './ContractSheet.tsx'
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
  const [editing, setEditing] = useState<ReadonlySet<number>>(new Set())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const field = useFieldError<ContractField>()
  const [addressOpen, setAddressOpen] = useState(false)
  const addressInput = useRef<HTMLTextAreaElement>(null)
  const lastBlank = useRef(-1)

  const save = useCallback((value: ContractDraft) => contractsApi.update(contract.id, toContractInput(value)), [contract.id])
  const { flush, stop, saveState, saveError } = useAutosave(save, draft, edits)

  const input = toContractInput(draft)
  const penalty = delayPenalty(input, facts.total)
  const blanks = contractBlanks(input, facts)

  function change(update: Partial<ContractDraft>, ...fixed: ContractField[]) {
    setDraft((current) => ({ ...current, ...update }))
    setEdits((count) => count + 1)
    setError('')
    fixed.forEach(field.clear)
  }

  function changeClause(key: number, update: Partial<DraftClause>) {
    change({ clauses: draft.clauses.map((clause) => (clause.key === key ? { ...clause, ...update } : clause)) }, `clause-${key}`)
  }

  function editClause(key: number, open: boolean) {
    setEditing((current) => new Set(open ? [...current, key] : [...current].filter((other) => other !== key)))
  }

  function startEditing(key: number) {
    flushSync(() => editClause(key, true))
    revealField(document.getElementById(clauseTextId(key)))
  }

  function addClause() {
    const clause = newClause()
    editClause(clause.key, true)
    change({ clauses: [...draft.clauses, clause] }, 'clauses')
  }

  function fillAddress() {
    flushSync(() => setAddressOpen(true))
    revealField(addressInput.current)
  }

  function goToNextBlank() {
    lastBlank.current = (lastBlank.current + 1) % blanks.length
    revealField(document.getElementById(blankId(blanks[lastBlank.current].slot)))
  }

  const removal = useUndoableRemoval(draft.clauses, (clauses) => change({ clauses }, 'clauses'))

  function numberField(name: ContractNumber, label: string, before: string, after: string, decimal = false) {
    return (
      <span className="contract-number">
        <span>
          {before}{' '}
          <input
            className={`input contract-number__input${draft[name].trim() ? '' : ' contract-number__input--blank'}`}
            aria-label={label}
            inputMode={decimal ? 'decimal' : 'numeric'}
            maxLength={5}
            value={draft[name]}
            onChange={(event) => change({ [name]: event.target.value }, name)}
            {...field.control(name)}
          />{' '}
          {after}
        </span>
        <ErrorText message={field.message(name)} id={field.errorId(name)} />
      </span>
    )
  }

  function blankAt(slot: BlankSlot) {
    const blank = blanks.find((candidate) => candidate.slot === slot)
    return blank && <ContractBlankField blank={blank} caseId={contract.caseId} onFillHere={fillAddress} />
  }

  const addressField =
    addressOpen || draft.clientAddress ? (
      <label className="field">
        <span className="muted">業主通訊地址</span>
        <textarea ref={addressInput} className="input" rows={2} maxLength={200} value={draft.clientAddress} onChange={(event) => change({ clientAddress: event.target.value })} />
      </label>
    ) : null

  const slots: ContractDraftSlots = {
    blank: blankAt,
    reviewDays: numberField('reviewDays', '審閱期（天）', '', '天'),
    penalty: (
      <>
        {numberField('delayPerMille', '每晚一天罰總價的千分之', '每晚一天罰總價的千分之', '', true)}
        {numberField('delayCapPercent', '違約金上限（總價的 %）', '最多總價的', '%')}
        {penalty && (
          <small>
            每晚一天 <Money amount={penalty.perDay} />，最多 <Money amount={penalty.cap} />。業主晚付款也一樣算。
          </small>
        )}
      </>
    ),
    payDays: numberField('payDays', '請款後幾天內付款', '設計師請款後', '天內付款。'),
    clientAddress: (
      <>
        {addressField ?? blankAt('clientAddress')}
        {facts.siteAddress && !draft.clientAddress.trim() && (
          <button type="button" className="button button--secondary button--small" onClick={() => change({ clientAddress: facts.siteAddress })}>
            和施工地址相同
          </button>
        )}
      </>
    ),
    clauses: (
      <>
        <p className="hint">預設條款是範例，不是法律意見。你改過的內容，下一份合約會沿用。</p>
        {draft.clauses.map((clause, index) => (
          <ContractClause
            key={clause.key}
            clause={clause}
            number={index + 1}
            editing={editing.has(clause.key)}
            field={field}
            onEdit={(open) => (open ? startEditing(clause.key) : editClause(clause.key, false))}
            onChange={(update) => changeClause(clause.key, update)}
            onRemove={() => removal.remove(clause, clause.title.trim())}
          />
        ))}
        <UndoNotice removal={removal} />
        <ErrorText message={field.message('clauses')} id={field.errorId('clauses')} />
        {draft.clauses.length < maxClauses && (
          <button type="button" className="button button--secondary" onClick={addClause} {...field.control('clauses')}>
            加一條
          </button>
        )}
      </>
    ),
  }

  async function send() {
    const problem = contractProblem(draft)
    if (problem) {
      setPreview(false)
      const broken = draft.clauses.find((clause) => problem.field === `clause-${clause.key}`)
      if (broken) {
        editClause(broken.key, true)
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
        <ContractChecks caseId={contract.caseId} input={input} facts={facts} blanks={blanks} onNextBlank={goToNextBlank} />
        <ContractSheet contract={{ ...contract, ...input }} draft={slots} />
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
