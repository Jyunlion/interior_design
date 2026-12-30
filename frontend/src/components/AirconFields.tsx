import { useEffect, useId, useRef, useState } from 'react'
import type { AirconArea, AirconInput } from '../api/types.ts'
import { airconDrains, airconKinds, airconPowers, isWindowUnit, maxAirconKind, maxAirconNote, maxAirconPlace, maxAirconQuantity, maxAirconText, withAirconKind } from '../lib/aircons.ts'
import { kilowatts } from '../lib/airconUnits.ts'
import { loadOf, otherRooms, rangeText, readKilowatts, roomsIn, sizesToOffer, toggledRoom, type AirconLoad } from '../lib/airconLoad.ts'
import AirconLoadNote from './AirconLoadNote.tsx'
import CountStepper from './CountStepper.tsx'
import SpecPart from './SpecPart.tsx'
import { DrainPicture } from './SpecPictures.tsx'
import { Chip, CommonText, KindPicker, LaterFields, Picks, TextField } from './SpecPickers.tsx'
import '../styles/aircons.css'

const commonPlaces = ['床尾上方', '床的側邊', '沙發側邊', '窗戶上方', '門上方']
const commonOutdoors = ['後陽台', '前陽台', '外牆', '頂樓']

type Props = { value: AirconInput; areas: AirconArea[]; onChange: (value: AirconInput) => void }

function HeatPicks({ value, areas, onChange }: Props) {
  const id = useId()
  const rooms = otherRooms(areas, value.space, value.alsoCools)
  const fits = (room: string) => toggledRoom(value.alsoCools, room).length <= maxAirconText
  return (
    <>
      <p id={id} className="cabinet-label">
        這個空間有
      </p>
      <div className="cabinet-picks" role="group" aria-labelledby={id}>
        <Chip active={value.westSun} onPick={() => onChange({ ...value, westSun: !value.westSun })}>
          西曬
        </Chip>
        <Chip active={value.topFloor} onPick={() => onChange({ ...value, topFloor: !value.topFloor })}>
          頂樓
        </Chip>
      </div>
      {rooms.length > 0 && (
        <details className="cabinet-more" open={value.alsoCools !== ''}>
          <summary>這台也要吹到別的空間{value.alsoCools && `：${value.alsoCools}`}</summary>
          <div className="cabinet-picks" role="group" aria-label="一起吹的空間">
            {rooms.map((room) => (
              <Chip key={room} active={roomsIn(value.alsoCools).includes(room)} onPick={() => fits(room) && onChange({ ...value, alsoCools: toggledRoom(value.alsoCools, room) })}>
                {room}
              </Chip>
            ))}
          </div>
        </details>
      )}
    </>
  )
}

function CapacityField({ value, load, onChange }: { value: number | null; load: AirconLoad | null; onChange: (coolingW: number | null) => void }) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState('')
  const reading = readKilowatts(typed)
  const text = reading.coolingW === value ? typed : value === null ? '' : String(value / 1000)
  const doubt = text === typed ? reading.doubt : ''

  useEffect(() => input.current?.setCustomValidity(doubt), [doubt])

  function type(next: string) {
    setTyped(next)
    onChange(readKilowatts(next).coolingW)
  }

  return (
    <div className="field">
      <label htmlFor={id}>冷房能力（kW）</label>
      <input ref={input} id={id} className="input" inputMode="decimal" autoComplete="off" maxLength={8} value={text} placeholder="還沒定可以先留空" aria-describedby={doubt ? `${id}-doubt` : undefined} aria-invalid={doubt !== '' || undefined} onChange={(event) => type(event.target.value)} />
      {doubt && (
        <p id={`${id}-doubt`} className="text-warning">
          {doubt}
        </p>
      )}
      <div className="cabinet-picks" role="group" aria-label="常見大小">
        {sizesToOffer(load, value).map((watts) => (
          <Chip key={watts} active={value === watts} onPick={() => type(value === watts ? '' : String(watts / 1000))}>
            {kilowatts(watts)}
          </Chip>
        ))}
      </div>
    </div>
  )
}

function AirconFields({ value, areas, folded = false, onChange }: Props & { folded?: boolean }) {
  const load = loadOf(areas, [value])
  const split = !isWindowUnit(value.kind)
  return (
    <>
      <KindPicker title="室內機種類" kinds={airconKinds} value={value.kind} max={maxAirconKind} placeholder="例：吊掛式、移動式" onChange={(kind) => onChange(withAirconKind(value, kind))} />
      <HeatPicks value={value} areas={areas} onChange={onChange} />
      {load ? <AirconLoadNote load={load} word="估算" tone="enough" text={`大約要 ${rangeText(load)}`} /> : <p className="hint">量了長寬就會估要多大</p>}
      <SpecPart name="大小">
        <CapacityField value={value.coolingW} load={load} onChange={(coolingW) => onChange({ ...value, coolingW })} />
      </SpecPart>
      <SpecPart name="室內機位置">
        <CommonText label="室內機位置" name="常見室內機位置" options={commonPlaces} max={maxAirconPlace} value={value.place} placeholder="例：床尾上方、避開直吹床頭" onChange={(place) => onChange({ ...value, place })} />
      </SpecPart>
      <LaterFields label={split ? '室外機、排水、電源、備註' : '電源、備註'} chosen={[...(split ? [value.outdoor, value.drain] : []), value.power, value.note]} folded={folded}>
        {split && (
          <>
            <SpecPart name="室外機位置">
              <CommonText label="室外機位置" name="常見室外機位置" options={commonOutdoors} max={maxAirconText} value={value.outdoor} placeholder="例：後陽台女兒牆上" onChange={(outdoor) => onChange({ ...value, outdoor })} />
            </SpecPart>
            <SpecPart name="排水">
              <Picks label="排水" options={airconDrains} value={value.drain} picture={(drain) => <DrainPicture drain={drain} />} onPick={(drain) => onChange({ ...value, drain })} />
            </SpecPart>
          </>
        )}
        <SpecPart name="電源">
          <Picks label="電源" className="aircon-picks" options={airconPowers} value={value.power} onPick={(power) => onChange({ ...value, power })} />
        </SpecPart>
        <TextField label="備註（選填）" seenBy="both" max={maxAirconNote} value={value.note} placeholder="例：品牌型號、管線走天花、留維修孔" onChange={(note) => onChange({ ...value, note })} />
      </LaterFields>
      <CountStepper label="一樣的有幾台" count={value.quantity} unit="台" max={maxAirconQuantity} fewer="少一台" more="多一台" onChange={(quantity) => onChange({ ...value, quantity })} />
    </>
  )
}

export default AirconFields
