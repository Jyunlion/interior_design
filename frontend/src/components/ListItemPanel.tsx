import { type ReactNode, useRef, useState } from 'react'
import { differs, useUnsavedEdit } from '../lib/unsavedEdits.ts'
import ErrorText from './ErrorText.tsx'
import SpacePicker from './SpacePicker.tsx'

type Props<D> = {
  start: D
  what: string
  spaces: string[]
  confirmed: boolean
  undoable: boolean
  fields: (draft: D, onChange: (draft: D) => void) => ReactNode
  incomplete: (draft: D) => boolean
  missing: string
  problemOf: (draft: D) => string
  onDone: () => void
  onSave: (draft: D) => Promise<boolean>
  onRemove: () => Promise<boolean>
}

function ListItemPanel<D extends { space: string }>({ start, what, spaces, confirmed, undoable, fields, incomplete, missing, problemOf, onDone, onSave, onRemove }: Props<D>) {
  const [opened] = useState(start)
  const [draft, setDraft] = useState(start)
  const form = useRef<HTMLFormElement>(null)
  const [removing, setRemoving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(change: () => Promise<boolean>) {
    setBusy(true)
    const done = await change()
    if (done) {
      onDone()
    }
    setBusy(false)
    return done
  }

  function change(next: D) {
    setDraft(next)
    setError('')
  }

  async function save(): Promise<boolean> {
    const problem = incomplete(draft) ? missing : problemOf(draft)
    if (problem) {
      setError(problem)
      return false
    }
    return run(() => onSave(draft))
  }

  useUnsavedEdit({ dirty: differs(draft, opened), what, save, undo: undoable ? () => onSave(opened) : undefined, element: form })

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
      ref={form}
      className="need-panel stack"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <SpacePicker value={draft.space} spaces={spaces} onChange={(space) => change({ ...draft, space })} />
      {incomplete(draft) && <ErrorText message={error} />}
      {fields(draft, change)}
      {confirmed && <p className="hint">業主確認過這一項，改了要再請業主確認。</p>}
      {!incomplete(draft) && <ErrorText message={error} />}
      <div className="button-row button-row--split">
        <button type="button" className="button button--danger-text" onClick={() => setRemoving(true)}>
          刪除
        </button>
        <button type="submit" className="button button--primary" disabled={busy || incomplete(draft)}>
          儲存
        </button>
      </div>
    </form>
  )
}

export default ListItemPanel
