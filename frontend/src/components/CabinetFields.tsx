import { type Ref, useId, useState } from 'react'
import type { CabinetInput } from '../api/types.ts'
import { fitsText, holdsByName, holdsOptions } from '../lib/cabinetHolds.ts'
import { cabinetDetails, cabinetForms, cabinetKinds, cabinetSizeRules, commonHardware, formByHeight, maxCabinetName, maxCabinetNote, maxCabinetText } from '../lib/cabinets.ts'
import SizeQuestions from './SizeQuestions.tsx'
import SpecPart from './SpecPart.tsx'
import { CabinetFormPicture } from './SpecPictures.tsx'
import { Chip, Picks, TextField } from './SpecPickers.tsx'
import { useCmFields } from './useCmFields.ts'

const sides = ['width', 'depth', 'height'] as const

type Props = { value: CabinetInput; nameRef?: Ref<HTMLInputElement>; onChange: (value: CabinetInput) => void }

function CabinetFields({ value, nameRef, onChange }: Props) {
  const [detailed] = useState(cabinetDetails(value).length > 0)
  const holdsId = useId()
  const fits = fitsText(value)
  const hardware = value.hardware.split('、').filter(Boolean)

  function resize(size: Partial<Pick<CabinetInput, 'heightCm' | 'toCeiling'>>) {
    const next = { ...value, ...size }
    onChange({ ...next, form: value.form === formByHeight(value) ? formByHeight(next) : value.form })
  }

  const sizes = useCmFields([
    { key: 'width', rule: cabinetSizeRules.width, value: value.widthCm, onChange: (widthCm) => onChange({ ...value, widthCm }) },
    { key: 'depth', rule: cabinetSizeRules.depth, value: value.depthCm, onChange: (depthCm) => onChange({ ...value, depthCm }) },
    { key: 'height', rule: cabinetSizeRules.height, value: value.heightCm, onChange: (heightCm) => resize({ heightCm, toCeiling: value.toCeiling && heightCm === null }) },
  ])

  function rename(name: string) {
    onChange({ ...value, name, holds: value.holds === holdsByName(value.name) ? holdsByName(name) : value.holds })
  }

  function toggleHardware(item: string) {
    const next = (hardware.includes(item) ? hardware.filter((other) => other !== item) : [...hardware, item]).join('、')
    if (next.length <= maxCabinetText) {
      onChange({ ...value, hardware: next })
    }
  }

  return (
    <>
      <label className="field">
        <span>櫃子名稱</span>
        <input ref={nameRef} className="input" maxLength={maxCabinetName} value={value.name} placeholder="例：鞋櫃、電視櫃、衣櫃" enterKeyHint="done" onChange={(event) => rename(event.target.value)} />
      </label>
      <Picks label="做法" options={cabinetKinds} value={value.kind} onPick={(kind) => onChange({ ...value, kind })} />
      <SpecPart name="size">
        <div className="cabinet-sizes">
          {sides.map((side) => (
            <label key={side} className="field">
              <span>{cabinetSizeRules[side].label}（cm）</span>
              <input className="input" {...sizes.inputProps(side)} placeholder={side === 'height' && value.toCeiling ? '到頂' : '未定'} />
            </label>
          ))}
        </div>
        <SizeQuestions {...sizes.questions} />
        <label className="checkbox">
          <input type="checkbox" checked={value.toCeiling} onChange={(event) => resize({ toCeiling: event.target.checked, heightCm: null })} />
          做到天花板（到頂）
        </label>
      </SpecPart>
      <Picks label="櫃型" options={cabinetForms} value={value.form} picture={(form) => <CabinetFormPicture form={form} />} onPick={(form) => onChange({ ...value, form })} />
      <p id={holdsId} className="cabinet-label">
        主要放什麼（選填）
      </p>
      <div className="cabinet-picks text-picks" role="group" aria-labelledby={holdsId}>
        {holdsOptions.map(({ key, label }) => (
          <Chip key={key} active={value.holds === key} onPick={() => onChange({ ...value, holds: value.holds === key ? undefined : key })}>
            {label}
          </Chip>
        ))}
      </div>
      {fits && <p className="hint">放得下{fits}（估計，業主看得到）</p>}
      <details className="cabinet-more" open={detailed}>
        <summary>門板、板材、五金、內部用途（選填）</summary>
        <div className="stack">
          <TextField label="門板或面材" max={maxCabinetText} value={value.door} placeholder="例：平光白、木紋對花" onChange={(door) => onChange({ ...value, door })} />
          <TextField label="板材" max={maxCabinetText} value={value.board} placeholder="例：E1 塑合板、木心板" onChange={(board) => onChange({ ...value, board })} />
          <TextField label="五金" max={maxCabinetText} value={value.hardware} placeholder="點下面的，或自己寫" onChange={(text) => onChange({ ...value, hardware: text })} />
          <div className="cabinet-picks" role="group" aria-label="常用五金">
            {commonHardware.map((item) => (
              <button key={item} type="button" className={`chip-link${hardware.includes(item) ? ' chip-link--active' : ''}`} aria-pressed={hardware.includes(item)} onClick={() => toggleHardware(item)}>
                {item}
              </button>
            ))}
          </div>
          <TextField label="內部收什麼、怎麼分" max={maxCabinetText} value={value.interior} placeholder="例：吊桿、抽屜、棉被層" onChange={(interior) => onChange({ ...value, interior })} />
        </div>
      </details>
      <TextField label="備註（選填）" seenBy="both" value={value.note} max={maxCabinetNote} placeholder="例：避開總開關、留插座孔" onChange={(note) => onChange({ ...value, note })} />
    </>
  )
}

export default CabinetFields
