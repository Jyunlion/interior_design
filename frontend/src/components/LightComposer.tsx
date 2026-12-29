import { useRef, useState } from 'react'
import type { Light, LightInput } from '../api/types.ts'
import { lightPresetsFor } from '../lib/lightPresets.ts'
import { amountText, blankLight, isStripKind, kelvinText, lightListed, lightSpecText, lightsNotListed, lightTitle, usualKelvin } from '../lib/lights.ts'
import { useUnsavedEdit } from '../lib/unsavedEdits.ts'
import { useListDraft } from '../lib/useListDraft.ts'
import { spaceMissing, useListSpace } from '../lib/useListSpace.ts'
import ErrorText from './ErrorText.tsx'
import LightFields from './LightFields.tsx'
import LightSpec from './LightSpec.tsx'
import ListImport from './ListImport.tsx'
import SpacePicker from './SpacePicker.tsx'

type Props = { lights: Light[]; spaces: string[]; space?: string; areaOf: (space: string) => number; onAdd: (lights: LightInput[]) => Promise<boolean> }

function LightComposer({ lights, spaces, space: opened, areaOf, onAdd }: Props) {
  const { draft, change: setDraft, startNext } = useListDraft<LightInput>(() => blankLight('', lights.findLast(({ kelvin }) => kelvin !== null)?.kelvin ?? usualKelvin))
  const { space, pick, keep } = useListSpace(draft.purpose, spaces, opened)
  const light = { ...draft, space: space ?? '' }
  const [added, setAdded] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const purpose = useRef<HTMLInputElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const area = space === null ? 0 : areaOf(space)
  const presets = lightsNotListed(lights, lightPresetsFor(space ?? '', area, draft.kelvin))

  function change(value: LightInput) {
    setDraft(value)
    setError('')
    setAdded('')
  }

  async function addPresets(picked: LightInput[]) {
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
    if (lightListed(lights, light)) {
      setError(`這個空間已經有一樣的燈，請點清單裡那一項改${isStripKind(draft.kind) ? '長度' : '盞數'}`)
      return false
    }
    setBusy(true)
    const saved = await onAdd([light])
    if (saved) {
      keep()
      setAdded(`已加入：${lightTitle(light)} ${amountText(light)}`)
      if (startNext(draft, { ...draft, quantity: 1, lengthCm: null, purpose: '', note: '' })) {
        purpose.current?.focus()
      }
    }
    setBusy(false)
    return saved
  }

  useUnsavedEdit({ dirty: [draft.purpose, draft.model, draft.hole, draft.note].some((text) => text.trim() !== '') || draft.lengthCm !== null, what: `要加的${draft.purpose.trim() || '燈具'}`, save: add, element: form })

  return (
    <section className="card stack" aria-label="加燈具">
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
          hint={`${area > 0 ? '嵌燈盞數照丈量的面積估' : '盞數是常見做法，量了面積會照面積估'}，${draft.kelvin === null ? '色溫先不填' : `色溫先用 ${kelvinText(draft.kelvin)}`}。不要的取消勾選，加入後都能改。`}
          inset
          suggestions={presets}
          keyOf={lightSpecText}
          line={(suggestion) => <LightSpec light={suggestion} />}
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
          <LightFields value={draft} purposeRef={purpose} onChange={change} />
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

export default LightComposer
