import { type ReactNode, useRef, useState } from 'react'
import { useUnsavedEdit } from '../lib/unsavedEdits.ts'
import { spaceMissing } from '../lib/useListSpace.ts'
import ErrorText from './ErrorText.tsx'
import SpacePicker from './SpacePicker.tsx'

type Spec = { space: string; kind: string }

type Props<T extends Spec> = {
  name: string
  formName: string
  thing: string
  kindMissing: string
  taken: string
  spaces: string[]
  space?: string
  listed: T[]
  blank: (space: string, kind: string | undefined, listed: T[]) => T
  moved: (draft: T, space: string) => T
  isListed: (draft: T) => boolean
  addedText: (added: T) => string
  fields: (draft: T, onChange: (draft: T) => void) => ReactNode
  onAdd: (added: T[]) => Promise<boolean>
}

function SpecComposer<T extends Spec>({ name, formName, thing, kindMissing, taken, spaces, space: opened, listed, blank, moved, isListed, addedText, fields, onAdd }: Props<T>) {
  const [space, setSpace] = useState(opened ?? null)
  const [typed, setTyped] = useState<{ draft: T; touched: boolean }>(() => ({ draft: blank(opened ?? '', undefined, listed), touched: false }))
  const { draft, touched } = typed
  const [added, setAdded] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const form = useRef<HTMLFormElement>(null)

  function change(value: T, byHand: boolean) {
    setTyped({ draft: value, touched: byHand })
    setError('')
    setAdded('')
  }

  async function add(): Promise<boolean> {
    if (!draft.kind.trim()) {
      setError(kindMissing)
      return false
    }
    if (space === null) {
      setError(spaceMissing)
      return false
    }
    const line = { ...draft, space }
    if (isListed(line)) {
      setError(taken)
      return false
    }
    setBusy(true)
    const saved = await onAdd([line])
    if (saved) {
      setAdded(`已加入：${addedText(line)}`)
      setTyped((current) => (current === typed ? { draft: blank(space, line.kind, [...listed, line]), touched: false } : current))
    }
    setBusy(false)
    return saved
  }

  useUnsavedEdit({ dirty: touched, what: `要加的${draft.kind.trim() || thing}`, save: add, element: form })

  return (
    <section className="card stack" aria-label={name}>
      <SpacePicker
        value={space}
        spaces={spaces}
        onChange={(chosen) => {
          setSpace(chosen)
          change(moved({ ...draft, space: space ?? '' }, chosen), touched)
        }}
      />
      {space !== null && (
        <form
          ref={form}
          className="stack"
          aria-label={formName}
          onSubmit={(event) => {
            event.preventDefault()
            void add()
          }}
        >
          {fields({ ...draft, space }, (value) => change(value, true))}
          <ErrorText message={error} />
          <button type="submit" className="button button--primary" disabled={busy}>
            加入清單
          </button>
        </form>
      )}
      <p role="status" className="list-added">
        {added}
      </p>
    </section>
  )
}

export default SpecComposer
