import { useRef, useState, type FormEvent } from 'react'
import type { Need, NeedInput } from '../api/types.ts'
import { alreadyListed, blankNeed } from '../lib/needs.ts'
import ErrorText from './ErrorText.tsx'
import NeedFields from './NeedFields.tsx'

type Props = { needs: Need[]; spaces: string[]; onAdd: (needs: NeedInput[]) => Promise<boolean> }

function NeedComposer({ needs, spaces, onAdd }: Props) {
  const [draft, setDraft] = useState<NeedInput>({ ...blankNeed, space: spaces[0] })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const text = useRef<HTMLInputElement>(null)

  async function add(event: FormEvent) {
    event.preventDefault()
    if (!draft.text.trim()) {
      setError('請先寫需求')
      text.current?.focus()
      return
    }
    if (alreadyListed(needs, draft)) {
      setError('這個空間已經有同樣的需求')
      return
    }
    setBusy(true)
    if (await onAdd([draft])) {
      setDraft({ ...blankNeed, space: draft.space })
      text.current?.focus()
    }
    setBusy(false)
  }

  return (
    <form className="card stack" aria-label="加一項需求" onSubmit={(event) => void add(event)}>
      <NeedFields
        value={draft}
        spaces={spaces}
        textLabel="業主說的需求"
        placeholder="例：要放得下掃地機器人"
        textRef={text}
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
