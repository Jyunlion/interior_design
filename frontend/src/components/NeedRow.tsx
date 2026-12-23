import { useRef, useState } from 'react'
import type { Need, NeedInput, NeedStatusInput } from '../api/types.ts'
import { needKinds, needStatuses, needTitle, maxNeedText } from '../lib/needs.ts'
import { useFieldError } from '../lib/useFieldError.ts'
import { differs, useUnsavedEdit } from '../lib/unsavedEdits.ts'
import type { RowEditors } from '../lib/useRowEditors.ts'
import ErrorText from './ErrorText.tsx'
import NeedFields from './NeedFields.tsx'
import NeedPriorityBadge from './NeedPriorityBadge.tsx'
import RowEditor from './RowEditor.tsx'

type Props = {
  need: Need
  spaces: string[]
  confirmed: boolean
  rows: RowEditors
  onStatus: (input: NeedStatusInput) => Promise<boolean>
  onSave: (input: NeedInput) => Promise<boolean>
  onRemove: () => Promise<boolean>
}

type Mode = 'actions' | 'skip' | 'edit' | 'remove'

function NeedPanel({ need, spaces, confirmed, onStatus, onSave, onRemove, rows }: Props) {
  const [mode, setMode] = useState<Mode>('actions')
  const [reason, setReason] = useState(need.skipReason)
  const [opened] = useState(need)
  const [draft, setDraft] = useState<NeedInput>(need)
  const [busy, setBusy] = useState(false)
  const field = useFieldError<'reason'>()
  const panel = useRef<HTMLDivElement>(null)
  const form = useRef<HTMLFormElement>(null)

  async function run(change: () => Promise<boolean>) {
    setBusy(true)
    const done = await change()
    if (done) {
      rows.close(need.id)
    }
    setBusy(false)
    return done
  }

  async function skip(): Promise<boolean> {
    if (!reason.trim()) {
      field.fail('reason', '請寫下原因，業主會看到')
      return false
    }
    return run(() => onStatus({ status: 'skipped', reason: reason.trim() }))
  }

  async function saveText(): Promise<boolean> {
    return draft.text.trim() !== '' && run(() => onSave({ ...draft, text: draft.text.trim() }))
  }

  useUnsavedEdit({
    dirty: mode === 'edit' ? differs(draft, opened) : mode === 'skip' && reason.trim() !== need.skipReason,
    what: needTitle(need),
    save: mode === 'edit' ? saveText : skip,
    undo: () => (mode === 'edit' ? onSave(opened) : onStatus({ status: opened.status, reason: opened.skipReason })),
    element: mode === 'edit' ? form : panel,
  })

  if (mode === 'edit') {
    return (
      <form
        ref={form}
        className="need-panel stack"
        onSubmit={(event) => {
          event.preventDefault()
          void saveText()
        }}
      >
        <NeedFields value={draft} spaces={spaces} textLabel="需求" priorities={needKinds} onChange={(value) => setDraft({ ...draft, ...value })} />
        {confirmed && <p className="hint">業主確認過這一項，改了內容要再請業主確認。</p>}
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" onClick={() => setMode('actions')}>
            取消
          </button>
          <button type="submit" className="button button--primary" disabled={busy || !draft.text.trim()}>
            儲存
          </button>
        </div>
      </form>
    )
  }

  if (mode === 'remove') {
    return (
      <div className="need-panel stack" role="alert">
        <p>{confirmed ? '業主確認過這一項。只是這次不做的話，請改選「這次不做」並寫原因；刪除後要再請業主確認。' : '刪除後救不回來。'}</p>
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" onClick={() => setMode('actions')}>
            不刪了
          </button>
          <button type="button" className="button button--danger" disabled={busy} onClick={() => void run(onRemove)}>
            確定刪除
          </button>
        </div>
      </div>
    )
  }

  return (
    <div ref={panel} className="need-panel stack">
      {need.priority !== 'fact' && (
        <div className="segmented segmented--4" role="group" aria-label={`處理狀態：${needTitle(need)}`}>
          {needStatuses.map(({ key, label }) => {
            const active = mode === 'skip' ? key === 'skipped' : key === need.status
            return (
              <button
                key={key}
                type="button"
                className={`segmented__option${active ? ' segmented__option--active' : ''}`}
                aria-pressed={active}
                disabled={busy}
                onClick={() => (key === 'skipped' ? setMode('skip') : void run(() => onStatus({ status: key, reason: '' })))}
              >
                {label}
              </button>
            )
          })}
        </div>
      )}
      {mode === 'skip' ? (
        <>
          <label className="field">
            <span>這次不做的原因（業主看得到）</span>
            <input
              className="input"
              maxLength={maxNeedText}
              value={reason}
              placeholder="例：管線移位費用高，先留插座以後再加"
              onChange={(e) => {
                setReason(e.target.value)
                field.clear('reason')
              }}
              {...field.control('reason')}
            />
          </label>
          <ErrorText message={field.message('reason')} id={field.errorId('reason')} />
          <button type="button" className="button button--primary" disabled={busy} onClick={() => void skip()}>
            存成這次不做
          </button>
        </>
      ) : (
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary button--small" onClick={() => setMode('edit')}>
            修改內容
          </button>
          <button type="button" className="button button--danger-text button--small" onClick={() => setMode('remove')}>
            刪除
          </button>
        </div>
      )}
    </div>
  )
}

function NeedRow(props: Props) {
  const { need, rows, onStatus } = props
  const [busy, setBusy] = useState(false)
  const planned = need.status === 'planned'

  async function toggle() {
    setBusy(true)
    await onStatus({ status: planned ? 'open' : 'planned', reason: '' })
    setBusy(false)
  }

  return (
    <li id={`item-${need.id}`} className={`need${need.needsReview ? ' need--review' : ''}`}>
      <div className="need__head">
        <button type="button" className="need__main" aria-expanded={rows.isOpen(need.id)} onClick={() => rows.toggle(need.id)}>
          <span className={`need__text${need.status === 'skipped' ? ' need__text--skipped' : ''}`}>{need.text}</span>
          <span className="need__meta">
            <NeedPriorityBadge priority={need.priority} />
            {need.addedByClient && <span className="muted">業主補充的</span>}
            {need.needsReview && <span className="text-warning">還沒看過</span>}
          </span>
          {need.clientNote && <span className="muted">業主備註：{need.clientNote}</span>}
          {need.status === 'skipped' && <span className="muted">這次不做：{need.skipReason}</span>}
        </button>
        {need.status !== 'skipped' && need.priority !== 'fact' && (
          <label className="need__check">
            <input type="checkbox" checked={planned} disabled={busy} aria-label={`已排進設計：${needTitle(need)}`} onChange={() => void toggle()} />
            <span aria-hidden="true">{planned ? '已排進' : '排進設計'}</span>
          </label>
        )}
      </div>
      <RowEditor rows={rows} row={need.id}>
        <NeedPanel {...props} />
      </RowEditor>
    </li>
  )
}

export default NeedRow
