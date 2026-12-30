import type { ReactNode } from 'react'
import { draftMeasurement, formatTenths, measurementMetrics, metricsText, type MeasurementDraft, type OpeningDraft, type OpeningKind, openingsProblem, typedHeight } from '../lib/measurements.ts'
import { measuredSizeText } from '../lib/measureEntry.ts'
import type { UndoableRemoval } from '../lib/useUndoableRemoval.ts'
import { rowOutline } from '../lib/roomOutline.ts'
import ErrorText from './ErrorText.tsx'
import MeasurementOpenings, { type InputBinding } from './MeasurementOpenings.tsx'
import RoomOutline from './spaces/RoomOutline.tsx'
import '../styles/measurements.css'
import '../styles/sheets.css'

type Props = {
  draft: MeasurementDraft
  open: boolean
  error: string
  bind: (key: string, field: 'name' | 'length' | 'width' | 'height' | 'count' | 'note') => InputBinding
  onToggle: () => void
  onUpdate: (patch: Partial<MeasurementDraft>) => void
  onAddOpening: (kind: OpeningKind) => void
  onUpdateOpening: (key: string, patch: Partial<OpeningDraft>) => void
  removal: UndoableRemoval<MeasurementDraft>
  scale: number
  photoCount?: number
  photos?: ReactNode
}

const sizes = [
  { field: 'length', label: '長 cm' },
  { field: 'width', label: '寬 cm' },
  { field: 'height', label: '天花高 cm' },
] as const

function removedName(draft: MeasurementDraft): string {
  return draft.name.trim() || (draft.length || draft.width || typedHeight(draft) ? '沒有名稱的空間' : '')
}

function MeasurementRow({ draft, open, error, bind, onToggle, onUpdate, onAddOpening, onUpdateOpening, removal, scale, photoCount = 0, photos }: Props) {
  const measured = draftMeasurement(draft)
  const warning = measured ? openingsProblem(measured) : ''
  return (
    <li id={`space-${draft.key}`} className={open ? 'measure-row measure-row--open' : 'measure-row'}>
      <button type="button" className="sheet-row__main measure-row__summary" aria-expanded={open} onClick={onToggle}>
        <span className={measured ? 'measure-row__outline' : 'measure-row__outline measure-row__outline--open'} aria-hidden="true">
          {measured && <RoomOutline lengthCm={measured.lengthCm} widthCm={measured.widthCm} box={rowOutline} scale={scale} />}
        </span>
        <span className="sheet-row__line">
          <span className="sheet-row__title">{draft.name.trim() || '未命名空間'}</span>
          <span className="measure-row__area">{measured && `${formatTenths(measurementMetrics(measured).pingTenths)} 坪`}</span>
        </span>
        {!open && (
          <span className={measured ? 'sheet-row__note sheet-row__note--one-line' : 'sheet-row__note text-warning'}>
            {measuredSizeText(draft)}
            {photoCount > 0 && `・${photoCount} 張照片`}
            {draft.note.trim() && `・${draft.note.trim()}`}
          </span>
        )}
      </button>
      {open && (
        <fieldset className="measure-fields">
          <legend className="visually-hidden">{draft.name || '未命名空間'}</legend>
          <div className="measure-fields__head">
            <label className="field">
              <span>空間</span>
              <input className="input" value={draft.name} maxLength={20} placeholder="例：客廳" {...bind(draft.key, 'name')} onChange={(e) => onUpdate({ name: e.target.value })} />
            </label>
            <button type="button" className="button button--danger-text button--small" aria-label={`刪除${draft.name || '這個空間'}`} onClick={() => removal.remove(draft, removedName(draft))}>
              刪除
            </button>
          </div>
          <div className="measure-fields__sizes">
            {sizes.map(({ field, label }) => (
              <label key={field} className="field">
                <span>{label}</span>
                <input
                  className="input"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  value={draft[field]}
                  placeholder={field === 'height' ? '選填' : undefined}
                  {...bind(draft.key, field)}
                  onChange={(e) => onUpdate(field === 'height' ? { height: e.target.value, heightFrom: undefined } : { [field]: e.target.value })}
                />
              </label>
            ))}
          </div>
          {draft.heightFrom && <p className="hint">天花高沿用{draft.heightFrom}</p>}
          <p className={measured ? 'measure-fields__metrics' : 'hint'} aria-live="polite">
            {measured ? metricsText(measurementMetrics(measured)).replaceAll(' ', '\u00a0') : '填長、寬就會算出坪數與周長'}
          </p>
          <MeasurementOpenings spaceName={draft.name || '這個空間'} openings={draft.openings} bind={bind} onAdd={onAddOpening} onChange={onUpdateOpening} onReplace={(openings) => onUpdate({ openings })} />
          {warning && <p className="hint text-warning">{warning}</p>}
          <ErrorText message={error} />
          {photos}
          <label className="field">
            <span>備註（選填）</span>
            <input className="input" value={draft.note} maxLength={100} placeholder="例：含走道、扣柱子" {...bind(draft.key, 'note')} onChange={(e) => onUpdate({ note: e.target.value })} />
          </label>
        </fieldset>
      )}
    </li>
  )
}

export default MeasurementRow
