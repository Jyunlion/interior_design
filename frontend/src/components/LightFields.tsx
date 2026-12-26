import { type ReactNode, type Ref, useId, useState } from 'react'
import type { LightInput } from '../api/types.ts'
import {
  commonKelvins,
  commonWatts,
  isStripKind,
  kelvinText,
  kelvinTone,
  lightDetails,
  lightKinds,
  lightLengthRule,
  maxLightHole,
  maxLightKind,
  maxLightModel,
  maxLightNote,
  maxLightPurpose,
  maxLightQuantity,
  maxLightWatts,
  withKind,
} from '../lib/lights.ts'
import CountStepper from './CountStepper.tsx'
import SizeQuestions from './SizeQuestions.tsx'
import { useCmFields } from './useCmFields.ts'
import '../styles/cabinets.css'
import '../styles/lights.css'

type Props = { value: LightInput; purposeRef?: Ref<HTMLInputElement>; onChange: (value: LightInput) => void }

function Chip({ active, label, onPick, children }: { active: boolean; label?: string; onPick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`chip-link${active ? ' chip-link--active' : ''}`} aria-pressed={active} aria-label={label} onClick={onPick}>
      {children}
    </button>
  )
}

function KindPicker({ value, onChange }: { value: string; onChange: (kind: string) => void }) {
  const titleId = useId()
  const [custom, setCustom] = useState(!lightKinds.some(({ kind }) => kind === value))

  function pick(kind: string, typing: boolean) {
    setCustom(typing)
    onChange(kind)
  }

  return (
    <>
      <p id={titleId} className="cabinet-label">
        種類
      </p>
      <div className="cabinet-picks" role="group" aria-labelledby={titleId}>
        {lightKinds.map(({ kind }) => (
          <Chip key={kind} active={!custom && value === kind} onPick={() => pick(kind, false)}>
            {kind}
          </Chip>
        ))}
        <Chip active={custom} label="其他種類" onPick={() => pick('', true)}>
          其他
        </Chip>
      </div>
      {custom && (
        <label className="field">
          <span>種類名稱</span>
          <input className="input" maxLength={maxLightKind} value={value} placeholder="例：落地燈、感應燈" onChange={(event) => onChange(event.target.value)} />
        </label>
      )}
    </>
  )
}

function LengthField({ value, onChange }: { value: number | null; onChange: (lengthCm: number | null) => void }) {
  const id = useId()
  const length = useCmFields([{ key: 'length', rule: lightLengthRule, value, onChange }])
  return (
    <div className="field">
      <label htmlFor={id}>長度（cm）</label>
      <input id={id} className="input" {...length.inputProps('length')} placeholder="還沒定可以先留空" />
      <SizeQuestions {...length.questions} />
    </div>
  )
}

function WattsField({ light, onChange }: { light: LightInput; onChange: (watts: number | null) => void }) {
  const id = useId()
  const strip = isStripKind(light.kind)

  function type(text: string) {
    const digits = text.normalize('NFKC').replace(/\D/g, '')
    onChange(digits ? Math.min(Number(digits), maxLightWatts) || null : null)
  }

  return (
    <div className="field">
      <label htmlFor={id}>{strip ? '每公尺幾瓦（W）' : '一盞幾瓦（W）'}</label>
      <div className="light-pick">
        <input id={id} className="input" inputMode="numeric" autoComplete="off" value={light.watts ?? ''} placeholder="未定" onChange={(event) => type(event.target.value)} />
        <div className="light-pick__common" role="group" aria-label="常用瓦數">
          {commonWatts(light.kind).map((watts) => (
            <Chip key={watts} active={light.watts === watts} onPick={() => onChange(watts)}>
              {watts}W
            </Chip>
          ))}
        </div>
      </div>
    </div>
  )
}

function KelvinPicker({ value, onChange }: { value: number | null; onChange: (kelvin: number | null) => void }) {
  const titleId = useId()
  const listed = value === null || commonKelvins.includes(value) ? commonKelvins : [...commonKelvins, value].sort((a, b) => a - b)
  return (
    <>
      <p id={titleId} className="cabinet-label">
        色溫{value !== null && `：${kelvinTone(value)}`}
      </p>
      <div className="light-kelvins" role="group" aria-labelledby={titleId}>
        {listed.map((kelvin) => (
          <Chip key={kelvin} active={value === kelvin} onPick={() => onChange(kelvin)}>
            {kelvinText(kelvin)}
          </Chip>
        ))}
        <Chip active={value === null} label="色溫未定" onPick={() => onChange(null)}>
          未定
        </Chip>
      </div>
    </>
  )
}

function TextField({ label, value, placeholder, max, inputRef, onChange }: { label: string; value: string; placeholder: string; max: number; inputRef?: Ref<HTMLInputElement>; onChange: (text: string) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input ref={inputRef} className="input" maxLength={max} value={value} placeholder={placeholder} enterKeyHint="done" onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

function LightFields({ value, purposeRef, onChange }: Props) {
  const [detailed] = useState(lightDetails(value).length > 0)
  return (
    <>
      <KindPicker value={value.kind} onChange={(kind) => onChange(withKind(value, kind))} />
      {isStripKind(value.kind) ? (
        <LengthField value={value.lengthCm} onChange={(lengthCm) => onChange({ ...value, lengthCm })} />
      ) : (
        <CountStepper label="盞數" count={value.quantity} unit="盞" max={maxLightQuantity} fewer="少一盞" more="多一盞" onChange={(quantity) => onChange({ ...value, quantity })} />
      )}
      <WattsField light={value} onChange={(watts) => onChange({ ...value, watts })} />
      <KelvinPicker value={value.kelvin} onChange={(kelvin) => onChange({ ...value, kelvin })} />
      <TextField label="位置" inputRef={purposeRef} max={maxLightPurpose} value={value.purpose} placeholder="例：天花、餐桌上方、床頭" onChange={(purpose) => onChange({ ...value, purpose })} />
      <details className="cabinet-more" open={detailed}>
        <summary>型號、開孔、備註（選填）</summary>
        <div className="stack">
          <TextField label="型號" max={maxLightModel} value={value.model} placeholder="例：舞光 9W 可調角度" onChange={(model) => onChange({ ...value, model })} />
          <TextField label="開孔尺寸" max={maxLightHole} value={value.hole} placeholder="例：9.5 公分" onChange={(hole) => onChange({ ...value, hole })} />
          <TextField label="備註（業主和師傅都看得到）" max={maxLightNote} value={value.note} placeholder="例：可調光、黑色燈框" onChange={(note) => onChange({ ...value, note })} />
        </div>
      </details>
    </>
  )
}

export default LightFields
