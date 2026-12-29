import { useRef, useState } from 'react'
import type { Outlet, OutletInput } from '../api/types.ts'
import { blankOutlet, notListed, outletListed, outletSpecText, outletTitle } from '../lib/outlets.ts'
import { presetsFor } from '../lib/outletPresets.ts'
import { useUnsavedEdit } from '../lib/unsavedEdits.ts'
import { useListDraft } from '../lib/useListDraft.ts'
import { spaceMissing, useListSpace } from '../lib/useListSpace.ts'
import ErrorText from './ErrorText.tsx'
import ListImport from './ListImport.tsx'
import OutletFields from './OutletFields.tsx'
import OutletSpec from './OutletSpec.tsx'
import SpacePicker from './SpacePicker.tsx'

type Props = { outlets: Outlet[]; spaces: string[]; space?: string; onAdd: (outlets: OutletInput[]) => Promise<boolean> }

function OutletComposer({ outlets, spaces, space: opened, onAdd }: Props) {
  const { draft, change: setDraft, startNext } = useListDraft<OutletInput>(blankOutlet(''))
  const { space, pick, keep } = useListSpace(draft.purpose, spaces, opened)
  const outlet = { ...draft, space: space ?? '' }
  const [added, setAdded] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const purpose = useRef<HTMLInputElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const presets = notListed(outlets, presetsFor(space ?? ''))

  function change(value: OutletInput) {
    setDraft(value)
    setError('')
    setAdded('')
  }

  async function addPresets(picked: OutletInput[]) {
    const saved = await onAdd(picked)
    if (saved) {
      setAdded(`已加入：${space}常用 ${picked.length} 項`)
    }
    return saved
  }

  async function add(): Promise<boolean> {
    if (!draft.kind.trim()) {
      setError('請選種類，或寫下種類名稱')
      return false
    }
    if (space === null) {
      setError(spaceMissing)
      return false
    }
    if (outletListed(outlets, outlet)) {
      setError('這個空間已經有同樣用途和高度的一項，請點清單裡那一項改數量')
      return false
    }
    setBusy(true)
    const saved = await onAdd([outlet])
    if (saved) {
      keep()
      setAdded(`已加入：${outletTitle(outlet)} ×${draft.quantity}`)
      if (startNext(draft, { ...draft, quantity: 1, purpose: '', note: '' })) {
        purpose.current?.focus()
      }
    }
    setBusy(false)
    return saved
  }

  useUnsavedEdit({ dirty: draft.purpose.trim() !== '' || draft.note.trim() !== '', what: `要加的${draft.purpose.trim() || '開關插座'}`, save: add, element: form })

  return (
    <section className="card stack" aria-label="加開關插座">
      <SpacePicker
        value={space}
        spaces={spaces}
        onChange={(chosen) => {
          pick(chosen)
          change(draft)
        }}
      />
      {space !== null && (
        <ListImport
          key={space}
          name={`${space}常用`}
          openLabel={`帶入${space}常用`}
          hint="數量和高度是常見做法，不要的取消勾選，加入後都能改。"
          inset
          suggestions={presets}
          keyOf={outletSpecText}
          line={(outlet) => <OutletSpec outlet={outlet} />}
          onAdd={addPresets}
        />
      )}
      {space !== null && (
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

export default OutletComposer
