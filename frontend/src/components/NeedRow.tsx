import { useRef, useState } from 'react'
import type { LandingThing, Need, NeedInput, NeedStatusInput } from '../api/types.ts'
import { needKinds, needStatuses, needStatusLabel, needTitle, maxNeedText, planAction, plannedLabel, skippedLabel } from '../lib/needs.ts'
import { landingSummaries } from '../lib/needLandings.ts'
import { useFieldError } from '../lib/useFieldError.ts'
import { differs, useUnsavedEdit } from '../lib/unsavedEdits.ts'
import type { RowEditors } from '../lib/useRowEditors.ts'
import ErrorText from './ErrorText.tsx'
import NeedFields from './NeedFields.tsx'
import NeedLandings, { type LandingCalls } from './NeedLandings.tsx'
import NeedPriorityBadge from './NeedPriorityBadge.tsx'
import SheetRow from './sheet/SheetRow.tsx'
import SeenBy from './SeenBy.tsx'

type Props = {
  need: Need
  spaces: string[]
  things: LandingThing[]
  landing: LandingCalls
  confirmed: boolean
  rows: RowEditors
  onStatus: (input: NeedStatusInput) => Promise<boolean>
  onSave: (input: NeedInput) => Promise<boolean>
  onRemove: () => Promise<boolean>
}

type Mode = 'actions' | 'skip' | 'edit' | 'remove'

function NeedPanel({ need, spaces, things, landing, confirmed, onStatus, onSave, onRemove, rows }: Props) {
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
        <p>{confirmed ? `業主確認過這一項。只是${skippedLabel(need)}的話，請改選「${skippedLabel(need)}」並寫原因；刪除後要再請業主確認。` : '刪除後救不回來。'}</p>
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
          {needStatuses.map((key) => {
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
                {key === 'planned' ? planAction(need) : needStatusLabel(need, key)}
              </button>
            )
          })}
        </div>
      )}
      {mode === 'actions' && need.priority !== 'fact' && need.status !== 'skipped' && <NeedLandings need={need} things={things} {...landing} />}
      {mode === 'skip' ? (
        <>
          <label className="field">
            <span>{skippedLabel(need)}的原因
              <SeenBy who="client" />
            </span>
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
            存成{skippedLabel(need)}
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
    <SheetRow
      id={need.id}
      rows={rows}
      needsReview={need.needsReview}
      editor={<NeedPanel {...props} />}
      lead={
        need.status !== 'skipped' && need.priority !== 'fact' ? (
          <label className="sheet-check">
            <input type="checkbox" checked={planned} disabled={busy} aria-label={`${plannedLabel(need)}：${needTitle(need)}`} onChange={() => void toggle()} />
          </label>
        ) : (
          <span className="sheet-check" />
        )
      }
    >
      <span className="sheet-row__line">
        <span className={need.status === 'skipped' ? 'sheet-row__what muted' : 'sheet-row__what sheet-row__title'}>{need.text}</span>
        <NeedPriorityBadge need={need} />
      </span>
      {need.addedByClient && <span className="sheet-row__note">業主補充的</span>}
      {need.clientNote && <span className="sheet-row__note">業主備註：{need.clientNote}</span>}
      {landingSummaries(need).map(({ text, warn }) => (
        <span key={text} className={warn ? 'sheet-row__note text-warning' : 'sheet-row__note'}>
          {text}
        </span>
      ))}
      {need.status === 'skipped' && <span className="sheet-row__note">{skippedLabel(need)}：{need.skipReason}</span>}
    </SheetRow>
  )
}

export default NeedRow
