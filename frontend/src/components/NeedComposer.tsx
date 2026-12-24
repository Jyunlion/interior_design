import { useRef, useState } from 'react'
import type { Need, NeedInput } from '../api/types.ts'
import { alreadyListed, blankNeed } from '../lib/needs.ts'
import { useUnsavedEdit } from '../lib/unsavedEdits.ts'
import ErrorText from './ErrorText.tsx'
import NeedFields from './NeedFields.tsx'

type Props = { needs: Need[]; spaces: string[]; onAdd: (needs: NeedInput[]) => Promise<boolean> }

function NeedComposer({ needs, spaces, onAdd }: Props) {
  const [draft, setDraft] = useState<NeedInput>({ ...blankNeed, space: spaces[0] })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const text = useRef<HTMLInputElement>(null)
  const form = useRef<HTMLFormElement>(null)

  async function add(): Promise<boolean> {
    if (!draft.text.trim()) {
      setError('請先寫需求')
      text.current?.focus()
      return false
    }
    if (alreadyListed(needs, draft)) {
      setError('這個空間已經有同樣的需求')
      return false
    }
    setBusy(true)
    const saved = await onAdd([draft])
    if (saved) {
      setDraft({ ...blankNeed, space: draft.space })
      text.current?.focus()
    }
    setBusy(false)
    return saved
  }

  useUnsavedEdit({ dirty: draft.text.trim() !== '', what: `要加的需求 ${draft.text.trim()}`, save: add, element: form })

  return (
    <form
      ref={form}
      className="card stack"
      aria-label="加一項需求"
      onSubmit={(event) => {
        event.preventDefault()
        void add()
      }}
    >
      <NeedFields
        value={draft}
        spaces={spaces}
        textLabel="業主說的需求"
        placeholder="例：要放得下掃地機器人"
        textRef={text}
        priorityFollowsText
        onChange={(value) => {
          setDraft({ ...draft, ...value })
          setError('')
        }}
      />
      <ErrorText message={error} />
      <button type="submit" className="button button--secondary" disabled={busy}>
        加入清單
      </button>
    </form>
  )
}

export default NeedComposer
