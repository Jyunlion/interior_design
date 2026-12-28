import { type ReactNode, type Ref, useId, useState } from 'react'
import type { DoorInput, Doorway } from '../api/types.ts'
import {
  commonFinishes,
  commonLocks,
  commonStoppers,
  doorKinds,
  doorOpenings,
  doorSizeRules,
  doorwaysOf,
  doorwayText,
  fullyMeasured,
  maxDoorKind,
  maxDoorNote,
  maxDoorPlace,
  maxDoorQuantity,
  maxDoorText,
  swingHint,
  swingsOf,
  withDoorKind,
  withOpening,
} from '../lib/doors.ts'
import CountStepper from './CountStepper.tsx'
import SizeQuestions from './SizeQuestions.tsx'
import { useCmFields } from './useCmFields.ts'
import '../styles/cabinets.css'
import '../styles/doors.css'

const sides = ['width', 'height'] as const

type Props = { value: DoorInput; doorways: Doorway[]; listed?: DoorInput[]; placeRef?: Ref<HTMLInputElement>; onChange: (value: DoorInput) => void }

function Chip({ active, label, onPick, children }: { active: boolean; label?: string; onPick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`chip-link${active ? ' chip-link--active' : ''}`} aria-pressed={active} aria-label={label} onClick={onPick}>
      {children}
    </button>
  )
}

function Picks({ label, className = 'cabinet-picks', options, value, onPick }: { label: string; className?: string; options: string[]; value: string; onPick: (option: string) => void }) {
  const id = useId()
  return (
    <>
      <p id={id} className="cabinet-label">
        {label}
      </p>
      <div className={className} role="group" aria-labelledby={id}>
        {options.map((option) => (
          <Chip key={option} active={value === option} onPick={() => onPick(option)}>
            {option}
          </Chip>
        ))}
      </div>
    </>
  )
}

function KindPicker({ value, onChange }: { value: string; onChange: (kind: string) => void }) {
  const titleId = useId()
  const [custom, setCustom] = useState(!doorKinds.some(({ kind }) => kind === value))

  function pick(kind: string, typing: boolean) {
    setCustom(typing)
    onChange(kind)
  }

  return (
    <>
      <p id={titleId} className="cabinet-label">
        門種
      </p>
      <div className="cabinet-picks" role="group" aria-labelledby={titleId}>
        {doorKinds.map(({ kind }) => (
          <Chip key={kind} active={!custom && value === kind} onPick={() => pick(kind, false)}>
            {kind}
          </Chip>
        ))}
        <Chip active={custom} label="其他門種" onPick={() => pick('', true)}>
          其他
        </Chip>
      </div>
      {custom && (
        <label className="field">
          <span>門種名稱</span>
          <input className="input" maxLength={maxDoorKind} value={value} placeholder="例：子母門、格柵門" onChange={(event) => onChange(event.target.value)} />
        </label>
      )}
    </>
  )
}

function SizeFields({ value, doorways, onChange }: Pick<Props, 'value' | 'doorways' | 'onChange'>) {
  const sizes = useCmFields([
    { key: 'width', rule: doorSizeRules.width, value: value.widthCm, onChange: (widthCm) => onChange({ ...value, widthCm }) },
    { key: 'height', rule: doorSizeRules.height, value: value.heightCm, onChange: (heightCm) => onChange({ ...value, heightCm }) },
  ])
  const measured = doorwaysOf(doorways, value.space).filter(fullyMeasured)
  return (
    <>
      <div className="door-sizes">
        {sides.map((side) => (
          <label key={side} className="field">
            <span>{doorSizeRules[side].label}（cm）</span>
            <input className="input" {...sizes.inputProps(side)} placeholder="未定" />
          </label>
        ))}
      </div>
      <SizeQuestions {...sizes.questions} />
      {measured.length > 0 ? (
        <Picks label="丈量到的門洞（cm）" options={[...new Set(measured.map(doorwayText))]} value={`${value.widthCm} × ${value.heightCm}`} onPick={(size) => onChange({ ...value, ...sizeOf(measured, size) })} />
      ) : (
        <p className="hint">丈量時量了這個空間的門，門洞會自己帶過來。</p>
      )}
    </>
  )
}

function sizeOf(measured: Doorway[], text: string): Partial<DoorInput> {
  const found = measured.find((doorway) => doorwayText(doorway) === text)
  return found ? { widthCm: found.widthCm, heightCm: found.heightCm } : {}
}

function TextField({ label, value, placeholder, max = maxDoorText, inputRef, onChange }: { label: string; value: string; placeholder: string; max?: number; inputRef?: Ref<HTMLInputElement>; onChange: (text: string) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input ref={inputRef} className="input" maxLength={max} value={value} placeholder={placeholder} enterKeyHint="done" onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

function CommonText({ options, name, ...field }: { label: string; name: string; options: string[]; value: string; placeholder: string; onChange: (text: string) => void }) {
  return (
    <>
      <TextField {...field} />
      <div className="cabinet-picks door-picks" role="group" aria-label={name}>
        {options.map((option) => (
          <Chip key={option} active={field.value === option} onPick={() => field.onChange(option)}>
            {option}
          </Chip>
        ))}
      </div>
    </>
  )
}

function DoorFields({ value, doorways, listed = [], placeRef, onChange }: Props) {
  const swings = swingsOf(value.opening)
  return (
    <>
      <KindPicker value={value.kind} onChange={(kind) => onChange(withDoorKind(value, kind, listed))} />
      <SizeFields value={value} doorways={doorways} onChange={onChange} />
      <Picks label="開法" options={doorOpenings.map(({ opening }) => opening)} value={value.opening} onPick={(opening) => onChange(withOpening(value, opening))} />
      {swings.length > 0 && (
        <>
          <Picks label="往哪邊開" className="door-swings" options={swings} value={value.swing} onPick={(swing) => onChange({ ...value, swing })} />
          <p className="hint">{swingHint}</p>
        </>
      )}
      <CommonText label="材質、顏色" name="常用材質" options={commonFinishes} value={value.finish} placeholder="點下面的，或寫型號、色號" onChange={(finish) => onChange({ ...value, finish })} />
      <CommonText label="門鎖" name="常用門鎖" options={commonLocks} value={value.lock} placeholder="點下面的，或自己寫" onChange={(lock) => onChange({ ...value, lock })} />
      <CommonText label="門止" name="常用門止" options={commonStoppers} value={value.stopper} placeholder="點下面的，或自己寫" onChange={(stopper) => onChange({ ...value, stopper })} />
      <TextField label="位置（選填）" inputRef={placeRef} max={maxDoorPlace} value={value.place} placeholder="例：往走道、更衣室這一樘" onChange={(place) => onChange({ ...value, place })} />
      <CountStepper label="一樣的有幾樘" count={value.quantity} unit="樘" max={maxDoorQuantity} fewer="少一樘" more="多一樘" onChange={(quantity) => onChange({ ...value, quantity })} />
      <TextField label="備註（選填，業主和師傅都看得到）" max={maxDoorNote} value={value.note} placeholder="例：門下留 1 公分、門框包到頂" onChange={(note) => onChange({ ...value, note })} />
    </>
  )
}

export default DoorFields
