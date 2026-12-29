import { useRef, useState } from 'react'
import type { Cabinet, CabinetInput } from '../api/types.ts'
import { cabinetPresetsFor } from '../lib/cabinetPresets.ts'
import { blankCabinet, cabinetListed, cabinetsNotListed, cabinetTitle } from '../lib/cabinets.ts'
import { useUnsavedEdit } from '../lib/unsavedEdits.ts'
import { useListDraft } from '../lib/useListDraft.ts'
import { spaceMissing, useListSpace } from '../lib/useListSpace.ts'
import CabinetFields from './CabinetFields.tsx'
import CabinetSpec from './CabinetSpec.tsx'
import ErrorText from './ErrorText.tsx'
import ListImport from './ListImport.tsx'
import SpacePicker from './SpacePicker.tsx'

type Props = { cabinets: Cabinet[]; spaces: string[]; space?: string; onAdd: (cabinets: CabinetInput[]) => Promise<boolean> }

function CabinetComposer({ cabinets, spaces, space: opened, onAdd }: Props) {
  const { draft, change: setDraft, startNext } = useListDraft<CabinetInput>(blankCabinet(''))
  const { space, pick, keep } = useListSpace(draft.name, spaces, opened)
  const cabinet = { ...draft, space: space ?? '' }
  const [added, setAdded] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const name = useRef<HTMLInputElement>(null)
  const form = useRef<HTMLFormElement>(null)

  function change(value: CabinetInput) {
    setDraft(value)
    setError('')
    setAdded('')
  }

  async function addPresets(picked: CabinetInput[]) {
    const saved = await onAdd(picked)
    if (saved) {
      setAdded(`已加入：${space}常用 ${picked.length} 座，點開每一座填寬度`)
    }
    return saved
  }

  async function add(): Promise<boolean> {
    if (!draft.name.trim()) {
      setError('請寫櫃子名稱')
      return false
    }
    if (space === null) {
      setError(spaceMissing)
      return false
    }
    if (cabinetListed(cabinets, cabinet)) {
      setError('這個空間已經有同名的櫃子，請換個名稱，例如「衣櫃 2」')
      return false
    }
    setBusy(true)
    const saved = await onAdd([cabinet])
    if (saved) {
      keep()
      setAdded(`已加入：${cabinetTitle(cabinet)}`)
      if (startNext(draft, { ...blankCabinet(''), kind: draft.kind, door: draft.door, board: draft.board, hardware: draft.hardware })) {
        name.current?.focus()
      }
    }
    setBusy(false)
    return saved
  }

  useUnsavedEdit({ dirty: draft.name.trim() !== '' || draft.widthCm !== null || draft.depthCm !== null || draft.note.trim() !== '', what: `要加的${draft.name.trim() || '櫃子'}`, save: add, element: form })

  return (
    <section className="card stack" aria-label="加櫃子">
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
          hint="深度和高度是常見做法，寬度要照現場填。不要的取消勾選，加入後都能改。"
          inset
          suggestions={cabinetsNotListed(cabinets, cabinetPresetsFor(space ?? ''))}
          keyOf={(cabinet) => cabinet.name}
          line={(cabinet) => <CabinetSpec cabinet={cabinet} />}
          onAdd={addPresets}
        />
      )}
      {space !== null && (
        <form
          ref={form}
          className="stack"
          aria-label="加一座"
          onSubmit={(event) => {
            event.preventDefault()
            void add()
          }}
        >
          <CabinetFields value={draft} nameRef={name} onChange={change} />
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

export default CabinetComposer
