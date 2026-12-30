import type { Ref } from 'react'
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
  swingsOf,
  withDoorKind,
  withOpening,
} from '../lib/doors.ts'
import CountStepper from './CountStepper.tsx'
import { DoorSwingPicture } from './SpecPictures.tsx'
import SizeQuestions from './SizeQuestions.tsx'
import SpecPart from './SpecPart.tsx'
import { CommonText, KindPicker, LaterFields, Picks, TextField } from './SpecPickers.tsx'
import { useCmFields } from './useCmFields.ts'
import '../styles/doors.css'

const sides = ['width', 'height'] as const

type Props = { value: DoorInput; doorways: Doorway[]; listed?: DoorInput[]; placeRef?: Ref<HTMLInputElement>; folded?: boolean; onChange: (value: DoorInput) => void }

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
      {measured.length > 0 && (
        <Picks label="丈量到的門洞（cm）" options={[...new Set(measured.map(doorwayText))]} value={`${value.widthCm} × ${value.heightCm}`} onPick={(size) => onChange({ ...value, ...sizeOf(measured, size) })} />
      )}
    </>
  )
}

function sizeOf(measured: Doorway[], text: string): Partial<DoorInput> {
  const found = measured.find((doorway) => doorwayText(doorway) === text)
  return found ? { widthCm: found.widthCm, heightCm: found.heightCm } : {}
}

function DoorFields({ value, doorways, listed = [], placeRef, folded = false, onChange }: Props) {
  const swings = swingsOf(value.opening)
  return (
    <>
      <KindPicker title="門種" kinds={doorKinds.map(({ kind }) => kind)} value={value.kind} max={maxDoorKind} placeholder="例：子母門、格柵門" onChange={(kind) => onChange(withDoorKind(value, kind, listed))} />
      <SpecPart name="size">
        <SizeFields value={value} doorways={doorways} onChange={onChange} />
      </SpecPart>
      <SpecPart name="swing">
        <Picks label="開法" options={doorOpenings.map(({ opening }) => opening)} value={value.opening} onPick={(opening) => onChange(withOpening(value, opening))} />
        {swings.length > 0 && (
          <Picks label="往哪邊開" options={swings} value={value.swing} picture={(swing) => <DoorSwingPicture opening={value.opening} swing={swing} />} onPick={(swing) => onChange({ ...value, swing })} />
        )}
      </SpecPart>
      <LaterFields label="材質、門鎖、門止、備註" chosen={[value.finish, value.lock, value.stopper, value.note]} folded={folded}>
        <SpecPart name="finish">
          <CommonText label="材質、顏色" name="常用材質" max={maxDoorText} options={commonFinishes} value={value.finish} placeholder="例：型號、色號" onChange={(finish) => onChange({ ...value, finish })} />
        </SpecPart>
        <SpecPart name="lock">
          <CommonText label="門鎖" name="常用門鎖" max={maxDoorText} options={commonLocks} value={value.lock} placeholder="例：電子鎖" onChange={(lock) => onChange({ ...value, lock })} />
        </SpecPart>
        <CommonText label="門止" name="常用門止" max={maxDoorText} options={commonStoppers} value={value.stopper} placeholder="例：隱藏式門止" onChange={(stopper) => onChange({ ...value, stopper })} />
        <TextField label="備註（選填）" seenBy="both" max={maxDoorNote} value={value.note} placeholder="例：門下留 1 公分、門框包到頂" onChange={(note) => onChange({ ...value, note })} />
      </LaterFields>
      <TextField label="位置（選填）" inputRef={placeRef} max={maxDoorPlace} value={value.place} placeholder="例：往走道、更衣室這一樘" onChange={(place) => onChange({ ...value, place })} />
      <CountStepper label="一樣的有幾樘" count={value.quantity} unit="樘" max={maxDoorQuantity} fewer="少一樘" more="多一樘" onChange={(quantity) => onChange({ ...value, quantity })} />
    </>
  )
}

export default DoorFields
