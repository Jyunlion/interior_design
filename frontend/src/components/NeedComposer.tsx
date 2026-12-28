import { useRef, useState } from 'react'
import type { Need, NeedInput } from '../api/types.ts'
import { wholeHome } from '../lib/clientList.ts'
import { alreadyListed, blankNeed } from '../lib/needs.ts'
import { useUnsavedEdit } from '../lib/unsavedEdits.ts'
import { useListDraft } from '../lib/useListDraft.ts'
import { spaceMissing, useListSpace } from '../lib/useListSpace.ts'
import ErrorText from './ErrorText.tsx'
import NeedFields from './NeedFields.tsx'
import SpacePicker from './SpacePicker.tsx'

type Props = { needs: Need[]; spaces: string[]; space?: string; onAdd: (needs: NeedInput[]) => Promise<boolean> }

function NeedComposer({ needs, spaces, space: opened, onAdd }: Props) {
  const { draft, change: setDraft, startNext } = useListDraft<NeedInput>(blankNeed)
  const { space, pick, keep } = useListSpace(draft.text, spaces, opened)
  const [added, setAdded] = useState('')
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
    if (space === null) {
      setError(spaceMissing)
      return false
    }
    const need = { ...draft, space }
    if (alreadyListed(needs, need)) {
      setError('這個空間已經有同樣的需求')
      return false
    }
    setBusy(true)
    const saved = await onAdd([need])
    if (saved) {
      setAdded(`已加入${space.trim() || wholeHome}：${need.text.trim()}`)
      keep()
      if (startNext(draft, blankNeed)) {
        text.current?.focus()
      }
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
        spacePicker={
          <SpacePicker
            value={space}
            spaces={spaces}
            onChange={(chosen) => {
              pick(chosen)
              setError('')
            }}
          />
        }
        textLabel="業主說的需求"
        placeholder="例：要放得下掃地機器人"
        textRef={text}
        priorityFollowsText
        onChange={(value) => {
          setDraft({ ...draft, ...value })
          setError('')
          setAdded('')
        }}
      />
      <ErrorText message={error} />
      <button type="submit" className="button button--secondary" disabled={busy}>
        加入清單
      </button>
      <p role="status" className="list-added">
        {added}
      </p>
    </form>
  )
}

export default NeedComposer
