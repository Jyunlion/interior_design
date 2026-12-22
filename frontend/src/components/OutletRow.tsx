import { useState } from 'react'
import type { Outlet, OutletInput } from '../api/types.ts'
import { heightText, outletListed, requestedKind, usualHeight } from '../lib/outlets.ts'
import ErrorText from './ErrorText.tsx'
import OutletFields from './OutletFields.tsx'
import SpacePicker from './SpacePicker.tsx'

type Props = {
  outlet: Outlet
  others: Outlet[]
  spaces: string[]
  confirmed: boolean
  open: boolean
  onToggle: () => void
  onSave: (input: OutletInput) => Promise<boolean>
  onRemove: () => Promise<boolean>
}

function startingDraft(outlet: Outlet): OutletInput {
  return outlet.kind === requestedKind ? { ...outlet, kind: '雙插', heightCm: usualHeight('雙插') } : outlet
}

function OutletPanel({ outlet, others, spaces, confirmed, onToggle, onSave, onRemove }: Omit<Props, 'open'>) {
  const [draft, setDraft] = useState<OutletInput>(startingDraft(outlet))
  const [removing, setRemoving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(change: () => Promise<boolean>) {
    setBusy(true)
    if (await change()) {
      onToggle()
    }
    setBusy(false)
  }

  function save() {
    if (outletListed(others, draft)) {
      setError('這個空間已經有同樣用途和高度的一項')
      return
    }
    void run(() => onSave(draft))
  }

  if (removing) {
    return (
      <div className="need-panel stack" role="alert">
        <p>{confirmed ? '業主確認過這一項，刪除後要再請業主確認。' : '刪除後救不回來。'}</p>
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" onClick={() => setRemoving(false)}>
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
    <form
      className="need-panel stack"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <SpacePicker value={draft.space} spaces={spaces} onChange={(space) => setDraft({ ...draft, space })} />
      <OutletFields
        value={draft}
        onChange={(value) => {
          setDraft(value)
          setError('')
        }}
      />
      {confirmed && <p className="hint">業主確認過這一項，改了要再請業主確認。</p>}
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--danger-text" onClick={() => setRemoving(true)}>
          刪除
        </button>
        <button type="submit" className="button button--primary" disabled={busy || !draft.kind.trim()}>
          儲存
        </button>
      </div>
    </form>
  )
}

function OutletRow(props: Props) {
  const { outlet, open, onToggle } = props
  const requested = outlet.kind === requestedKind
  return (
    <li id={`item-${outlet.id}`} className={`need${outlet.needsReview ? ' need--review' : ''}`}>
      <button type="button" className="outlet-row" aria-expanded={open} onClick={onToggle}>
        <span className="outlet-row__what">
          <span className="need__text">{requested ? outlet.purpose : outlet.kind}</span>
          {!requested && outlet.purpose && <span>{outlet.purpose}</span>}
          {outlet.note && <span className="muted">備註：{outlet.note}</span>}
          {outlet.clientNote && <span className="muted">業主備註：{outlet.clientNote}</span>}
          {outlet.addedByClient && <span className="muted">{requested ? '業主想加的，點開填種類和高度' : '業主補充的'}</span>}
          {outlet.needsReview && <span className="text-warning">還沒看過</span>}
        </span>
        {!requested && (
          <span className="outlet-row__numbers">
            <strong>×{outlet.quantity}</strong>
            <span className="muted">{heightText(outlet.heightCm)}</span>
          </span>
        )}
      </button>
      {open && <OutletPanel {...props} />}
    </li>
  )
}

export default OutletRow
