import type { Ref } from 'react'
import { maxOpenings, openingLabels, type MeasurementField, type OpeningDraft, type OpeningKind } from '../lib/measurements.ts'

type InputBinding = { ref: Ref<HTMLInputElement>; 'aria-invalid': boolean | undefined }

type Props = {
  spaceName: string
  openings: OpeningDraft[]
  bind: (key: string, field: MeasurementField) => InputBinding
  onAdd: (kind: OpeningKind) => void
  onChange: (key: string, patch: Partial<OpeningDraft>) => void
  onRemove: (key: string) => void
}

const kinds: OpeningKind[] = ['door', 'window']

function MeasurementOpenings({ spaceName, openings, bind, onAdd, onChange, onRemove }: Props) {
  return (
    <div className="measure-openings">
      {openings.map((opening) => {
        const label = openingLabels[opening.kind]
        return (
          <div key={opening.key} className="measure-opening" role="group" aria-label={`${spaceName}的${label}`}>
            <label className="field">
              <span>{label}寬 cm</span>
              <input className="input" inputMode="numeric" pattern="[0-9]*" value={opening.width} {...bind(opening.key, 'width')} onChange={(e) => onChange(opening.key, { width: e.target.value })} />
            </label>
            <label className="field">
              <span>{label}高 cm</span>
              <input className="input" inputMode="numeric" pattern="[0-9]*" value={opening.height} {...bind(opening.key, 'height')} onChange={(e) => onChange(opening.key, { height: e.target.value })} />
            </label>
            <label className="field">
              <span>數量</span>
              <input className="input" inputMode="numeric" pattern="[0-9]*" value={opening.count} {...bind(opening.key, 'count')} onChange={(e) => onChange(opening.key, { count: e.target.value })} />
            </label>
            <button type="button" className="button button--danger-text button--small" aria-label={`刪除${spaceName}的${label}`} onClick={() => onRemove(opening.key)}>
              刪除
            </button>
          </div>
        )
      })}
      {openings.length < maxOpenings && (
        <div className="unit-picks" role="group" aria-label={`${spaceName}扣門窗`}>
          {kinds.map((kind) => (
            <button key={kind} type="button" className="chip-link" onClick={() => onAdd(kind)}>
              ＋ {openingLabels[kind]}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default MeasurementOpenings
