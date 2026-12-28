import { useRef, useState } from 'react'
import type { Door, DoorInput, Doorway } from '../api/types.ts'
import { blankDoor, doorListed, doorTitle, measuredSize, movedTo } from '../lib/doors.ts'
import { useUnsavedEdit } from '../lib/unsavedEdits.ts'
import { spaceMissing } from '../lib/useListSpace.ts'
import DoorFields from './DoorFields.tsx'
import ErrorText from './ErrorText.tsx'
import SpacePicker from './SpacePicker.tsx'

type Props = { doors: Door[]; doorways: Doorway[]; spaces: string[]; space?: string; onAdd: (doors: DoorInput[]) => Promise<boolean> }

function DoorComposer({ doors, doorways, spaces, space: opened, onAdd }: Props) {
  const [space, setSpace] = useState(opened ?? null)
  const [typed, setTyped] = useState<{ draft: DoorInput; touched: boolean }>(() => ({ draft: freshDoor(opened ?? '', undefined, doors), touched: false }))
  const { draft, touched } = typed
  const [added, setAdded] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const form = useRef<HTMLFormElement>(null)

  function freshDoor(inSpace: string, kind: string | undefined, listed: DoorInput[]): DoorInput {
    return { ...blankDoor(inSpace, kind, listed), ...measuredSize(doorways, inSpace, listed) }
  }

  function change(value: DoorInput, byHand: boolean) {
    setTyped({ draft: value, touched: byHand })
    setError('')
    setAdded('')
  }

  async function add(): Promise<boolean> {
    if (!draft.kind.trim()) {
      setError('請選門種，或寫下門種名稱')
      return false
    }
    if (space === null) {
      setError(spaceMissing)
      return false
    }
    const door = { ...draft, space }
    if (doorListed(doors, door)) {
      setError('這個空間已經有一樣的門，請點清單裡那一項改樘數')
      return false
    }
    setBusy(true)
    const saved = await onAdd([door])
    if (saved) {
      setAdded(`已加入：${doorTitle(door)} ${door.quantity} 樘`)
      setTyped((current) => (current === typed ? { draft: freshDoor(space, door.kind, [...doors, door]), touched: false } : current))
    }
    setBusy(false)
    return saved
  }

  useUnsavedEdit({ dirty: touched, what: `要加的${draft.kind.trim() || '門'}`, save: add, element: form })

  return (
    <section className="card stack" aria-label="加室內門">
      <SpacePicker
        value={space}
        spaces={spaces}
        onChange={(chosen) => {
          setSpace(chosen)
          change(movedTo({ ...draft, space: space ?? '' }, chosen, doorways, doors), touched)
        }}
      />
      <form
        ref={form}
        className="stack"
        aria-label="加一樘"
        onSubmit={(event) => {
          event.preventDefault()
          void add()
        }}
      >
        <DoorFields
          key={doors.length}
          value={{ ...draft, space: space ?? '' }}
          doorways={doorways}
          listed={doors}
          onChange={(value) => change(value, true)}
        />
        <ErrorText message={error} />
        <button type="submit" className="button button--secondary" disabled={busy}>
          加入清單
        </button>
      </form>
      <p role="status" className="list-added">
        {added}
      </p>
    </section>
  )
}

export default DoorComposer
