import { useRef, useState } from 'react'
import type { Outlet, OutletInput } from '../api/types.ts'
import { blankOutlet, notListed, outletListed, outletSpecText, outletTitle } from '../lib/outlets.ts'
import { presetsFor } from '../lib/outletPresets.ts'
import { useUnsavedEdit } from '../lib/unsavedEdits.ts'
import ErrorText from './ErrorText.tsx'
import ListImport from './ListImport.tsx'
import OutletFields from './OutletFields.tsx'
import OutletSpec from './OutletSpec.tsx'
import SpacePicker from './SpacePicker.tsx'

type Props = { outlets: Outlet[]; spaces: string[]; onAdd: (outlets: OutletInput[]) => Promise<boolean> }

function OutletComposer({ outlets, spaces, onAdd }: Props) {
  const [draft, setDraft] = useState<OutletInput>(blankOutlet(spaces[0]))
  const [added, setAdded] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const purpose = useRef<HTMLInputElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const presets = notListed(outlets, presetsFor(draft.space))

  function change(value: OutletInput) {
    setDraft(value)
    setError('')
    setAdded('')
  }

  async function addPresets(picked: OutletInput[]) {
    const saved = await onAdd(picked)
    if (saved) {
      setAdded(`已加入：${draft.space}常用 ${picked.length} 項`)
    }
    return saved
  }

  async function add(): Promise<boolean> {
    if (!draft.kind.trim()) {
      setError('請選種類，或寫下種類名稱')
      return false
    }
    if (outletListed(outlets, draft)) {
      setError('這個空間已經有同樣用途和高度的一項，請點清單裡那一項改數量')
      return false
    }
    setBusy(true)
    const saved = await onAdd([draft])
    if (saved) {
      setAdded(`已加入：${outletTitle(draft)} ×${draft.quantity}`)
      setDraft({ ...draft, quantity: 1, purpose: '', note: '' })
      purpose.current?.focus()
    }
    setBusy(false)
    return saved
  }

  useUnsavedEdit({ dirty: draft.purpose.trim() !== '' || draft.note.trim() !== '', what: `要加的${draft.purpose.trim() || '開關插座'}`, save: add, element: form })

  return (
    <section className="card stack" aria-label="加開關插座">
      <SpacePicker value={draft.space} spaces={spaces} onChange={(space) => change({ ...draft, space })} />
      <ListImport
        key={draft.space}
        name={`${draft.space}常用`}
        openLabel={`帶入${draft.space}常用`}
        hint="數量和高度是常見做法，不要的取消勾選，加入後都能改。"
        inset
        suggestions={presets}
        keyOf={outletSpecText}
        line={(outlet) => <OutletSpec outlet={outlet} />}
        onAdd={addPresets}
      />
      <form
        ref={form}
        className="stack"
        aria-label="加一項"
        onSubmit={(event) => {
          event.preventDefault()
          void add()
        }}
      >
        <OutletFields value={draft} purposeRef={purpose} onChange={change} />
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

export default OutletComposer
