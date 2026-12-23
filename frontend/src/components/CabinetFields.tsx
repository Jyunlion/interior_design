import { type Ref, useId, useState } from 'react'
import type { CabinetInput } from '../api/types.ts'
import { cabinetDetails, cabinetForms, cabinetKinds, commonHardware, formByHeight, maxCabinetDepth, maxCabinetHeight, maxCabinetName, maxCabinetNote, maxCabinetText, maxCabinetWidth } from '../lib/cabinets.ts'

type Props = { value: CabinetInput; nameRef?: Ref<HTMLInputElement>; onChange: (value: CabinetInput) => void }

function Picks<T extends string>({ label, options, value, onPick }: { label: string; options: T[]; value: string; onPick: (option: T) => void }) {
  const id = useId()
  return (
    <>
      <p id={id} className="cabinet-label">
        {label}
      </p>
      <div className="cabinet-picks" role="group" aria-labelledby={id}>
        {options.map((option) => (
          <button key={option} type="button" className={`chip-link${value === option ? ' chip-link--active' : ''}`} aria-pressed={value === option} onClick={() => onPick(option)}>
            {option}
          </button>
        ))}
      </div>
    </>
  )
}

type SizeProps = { label: string; value: number | null; max: number; placeholder?: string; onChange: (cm: number | null) => void }

function SizeField({ label, value, max, placeholder = '未定', onChange }: SizeProps) {
  return (
    <label className="field">
      <span>{label}（cm）</span>
      <input
        className="input"
        inputMode="numeric"
        value={value ?? ''}
        placeholder={placeholder}
        onChange={(event) => {
          const typed = Number(event.target.value.replace(/\D/g, ''))
          onChange(typed === 0 ? null : Math.min(typed, max))
        }}
      />
    </label>
  )
}

function TextField({ label, value, placeholder, max = maxCabinetText, onChange }: { label: string; value: string; placeholder: string; max?: number; onChange: (text: string) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input className="input" maxLength={max} value={value} placeholder={placeholder} enterKeyHint="done" onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

function CabinetFields({ value, nameRef, onChange }: Props) {
  const [detailed] = useState(cabinetDetails(value).length > 0)
  const hardware = value.hardware.split('、').filter(Boolean)

  function resize(size: Partial<Pick<CabinetInput, 'heightCm' | 'toCeiling'>>) {
    const next = { ...value, ...size }
    onChange({ ...next, form: value.form === formByHeight(value) ? formByHeight(next) : value.form })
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
        <input ref={nameRef} className="input" maxLength={maxCabinetName} value={value.name} placeholder="例：鞋櫃、電視櫃、衣櫃" enterKeyHint="done" onChange={(event) => onChange({ ...value, name: event.target.value })} />
      </label>
      <Picks label="做法" options={cabinetKinds} value={value.kind} onPick={(kind) => onChange({ ...value, kind })} />
      <div className="cabinet-sizes">
        <SizeField label="寬" value={value.widthCm} max={maxCabinetWidth} onChange={(widthCm) => onChange({ ...value, widthCm })} />
        <SizeField label="深" value={value.depthCm} max={maxCabinetDepth} onChange={(depthCm) => onChange({ ...value, depthCm })} />
        <SizeField label="高" value={value.heightCm} max={maxCabinetHeight} placeholder={value.toCeiling ? '到頂' : '未定'} onChange={(heightCm) => resize({ heightCm, toCeiling: value.toCeiling && heightCm === null })} />
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={value.toCeiling} onChange={(event) => resize({ toCeiling: event.target.checked, heightCm: null })} />
        做到天花板（到頂）
      </label>
      <Picks label="櫃型（高矮價錢不同，報價分開算）" options={cabinetForms} value={value.form} onPick={(form) => onChange({ ...value, form })} />
      <details className="cabinet-more" open={detailed}>
        <summary>門板、板材、五金、內部用途（選填）</summary>
        <div className="stack">
          <TextField label="門板或面材" value={value.door} placeholder="例：平光白、木紋對花" onChange={(door) => onChange({ ...value, door })} />
          <TextField label="板材" value={value.board} placeholder="例：E1 塑合板、木心板" onChange={(board) => onChange({ ...value, board })} />
          <TextField label="五金" value={value.hardware} placeholder="點下面的，或自己寫" onChange={(text) => onChange({ ...value, hardware: text })} />
          <div className="cabinet-picks" role="group" aria-label="常用五金">
            {commonHardware.map((item) => (
              <button key={item} type="button" className={`chip-link${hardware.includes(item) ? ' chip-link--active' : ''}`} aria-pressed={hardware.includes(item)} onClick={() => toggleHardware(item)}>
                {item}
              </button>
            ))}
          </div>
          <TextField label="內部收什麼、怎麼分" value={value.interior} placeholder="例：吊桿、抽屜、棉被層" onChange={(interior) => onChange({ ...value, interior })} />
        </div>
      </details>
      <TextField label="備註（選填，業主和師傅都看得到）" value={value.note} max={maxCabinetNote} placeholder="例：避開總開關、留插座孔" onChange={(note) => onChange({ ...value, note })} />
    </>
  )
}

export default CabinetFields
