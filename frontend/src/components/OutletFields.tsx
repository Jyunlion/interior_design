import { type Ref, useId, useState } from 'react'
import type { OutletInput } from '../api/types.ts'
import { commonHeights, heightText, maxOutletKind, maxOutletNote, maxOutletPurpose, maxOutletQuantity, outletHeightRule, outletKinds, usualHeight } from '../lib/outlets.ts'
import CountStepper from './CountStepper.tsx'
import SeenBy from './SeenBy.tsx'
import { OutletSymbol } from './share/EquipmentSymbols.tsx'
import SizeQuestions from './SizeQuestions.tsx'
import SpecPart from './SpecPart.tsx'
import { useCmFields } from './useCmFields.ts'

type Props = { value: OutletInput; purposeRef?: Ref<HTMLInputElement>; onChange: (value: OutletInput) => void }

function KindPicker({ value, onChange }: { value: string; onChange: (kind: string) => void }) {
  const titleId = useId()
  const [custom, setCustom] = useState(!outletKinds.some(({ kind }) => kind === value))

  function pick(kind: string, typing: boolean) {
    setCustom(typing)
    onChange(kind)
  }

  return (
    <>
      <p id={titleId} className="outlet-kinds__title">
        種類
      </p>
      <div className="symbol-picks" role="group" aria-labelledby={titleId}>
        {outletKinds.map(({ kind }) => (
          <button key={kind} type="button" className={`chip-link${!custom && value === kind ? ' chip-link--active' : ''}`} aria-pressed={!custom && value === kind} onClick={() => pick(kind, false)}>
            <OutletSymbol kind={kind} />
            {kind}
          </button>
        ))}
        <button type="button" className={`chip-link${custom ? ' chip-link--active' : ''}`} aria-pressed={custom} onClick={() => pick('', true)}>
          <OutletSymbol kind="" />
          其他種類
        </button>
      </div>
      {custom && (
        <label className="field">
          <span>種類名稱</span>
          <input className="input" maxLength={maxOutletKind} value={value} placeholder="例：地板插座" onChange={(e) => onChange(e.target.value)} />
        </label>
      )}
    </>
  )
}

function HeightField({ value, onChange }: { value: number | null; onChange: (heightCm: number | null) => void }) {
  const id = useId()
  const height = useCmFields([{ key: 'height', rule: outletHeightRule, value, onChange }])
  return (
    <div className="field">
      <label htmlFor={id}>離地高度（cm，從完成的地板量）</label>
      <input
        id={id}
        className="input"
        {...height.inputProps('height')}
        placeholder="還沒定可以先留空"
      />
      <SizeQuestions {...height.questions} />
      <div className="outlet-heights" role="group" aria-label="常用高度">
        {[...commonHeights, null].map((common) => (
          <button key={common ?? 'open'} type="button" className={`chip-link${value === common ? ' chip-link--active' : ''}`} aria-pressed={value === common} aria-label={heightText(common)} onClick={() => onChange(common)}>
            {common ?? '未定'}
          </button>
        ))}
      </div>
    </div>
  )
}

function OutletFields({ value, purposeRef, onChange }: Props) {
  function changeKind(kind: string) {
    const untouched = value.heightCm === usualHeight(value.kind)
    onChange({ ...value, kind, heightCm: untouched ? usualHeight(kind) : value.heightCm })
  }

  return (
    <>
      <KindPicker value={value.kind} onChange={changeKind} />
      <CountStepper label="數量" count={value.quantity} max={maxOutletQuantity} fewer="少一個" more="多一個" onChange={(quantity) => onChange({ ...value, quantity })} />
      <SpecPart name="height">
        <HeightField value={value.heightCm} onChange={(heightCm) => onChange({ ...value, heightCm })} />
      </SpecPart>
      <label className="field">
        <span>用途或位置</span>
        <input ref={purposeRef} className="input" maxLength={maxOutletPurpose} value={value.purpose} placeholder="例：床頭、電鍋、洗衣機" enterKeyHint="done" onChange={(e) => onChange({ ...value, purpose: e.target.value })} />
      </label>
      <label className="field">
        <span>
          備註（選填）
          <SeenBy who="both" />
        </span>
        <input className="input" maxLength={maxOutletNote} value={value.note} placeholder="例：面板用黑色、避開櫃體側板" enterKeyHint="done" onChange={(e) => onChange({ ...value, note: e.target.value })} />
      </label>
    </>
  )
}

export default OutletFields
