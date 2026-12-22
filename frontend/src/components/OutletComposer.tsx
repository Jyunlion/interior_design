import { type FormEvent, useRef, useState } from 'react'
import type { Outlet, OutletInput } from '../api/types.ts'
import { blankOutlet, notListed, outletListed, outletSpecText, outletTitle } from '../lib/outlets.ts'
import { presetsFor } from '../lib/outletPresets.ts'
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

  async function add(event: FormEvent) {
    event.preventDefault()
    if (!draft.kind.trim()) {
      setError('請選種類，或寫下種類名稱')
      return
    }
    if (outletListed(outlets, draft)) {
      setError('這個空間已經有同樣用途和高度的一項，請點清單裡那一項改數量')
      return
    }
    setBusy(true)
    if (await onAdd([draft])) {
      setAdded(`已加入：${outletTitle(draft)} ×${draft.quantity}`)
      setDraft({ ...draft, quantity: 1, purpose: '', note: '' })
      purpose.current?.focus()
    }
    setBusy(false)
  }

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
      <form className="stack" aria-label="加一項" onSubmit={(event) => void add(event)}>
        <OutletFields value={draft} purposeRef={purpose} onChange={change} />
        <ErrorText message={error} />
        <button type="submit" className="button button--secondary" disabled={busy}>
          加入清單
        </button>
      </form>
      <p role="status" className="outlet-added">
        {added}
      </p>
    </section>
  )
}

export default OutletComposer
