import type { TradeTags } from '../../lib/drawingTrades.ts'
import { tradesOf } from '../../lib/drawingTrades.ts'
import { revisionKinds } from '../../lib/drawingUpdates.ts'
import DrawingTradesField from '../DrawingTradesField.tsx'

export function RevisionKindChips({ value, onChange }: { value: string[]; onChange: (kinds: string[]) => void }) {
  return (
    <div className="chip-row" role="group" aria-label="改了哪一種">
      {revisionKinds.map((kind) => {
        const picked = value.includes(kind)
        return (
          <button
            key={kind}
            type="button"
            className={`chip-link${picked ? ' chip-link--active' : ''}`}
            aria-pressed={picked}
            onClick={() => onChange(picked ? value.filter((other) => other !== kind) : [...value, kind])}
          >
            {kind}
          </button>
        )
      })}
    </div>
  )
}

type TradesProps = { tags: TradeTags; known: string[]; affectsCrews: boolean; onTagsChange: (tags: TradeTags) => void; onAffectsCrewsChange: (affects: boolean) => void }

export function RevisionTradesField({ tags, known, affectsCrews, onTagsChange, onAffectsCrewsChange }: TradesProps) {
  return (
    <>
      {affectsCrews && (
        <DrawingTradesField
          value={tags}
          known={known}
          label="這次改版影響哪些工種（可複選）"
          hint={
            tradesOf(tags).length > 0
              ? '開過舊圖、還沒完工的這些師傅，連結會跳出「圖面更新了」，要按「我看過新版」。'
              : '沒選工種時，每一組開過舊圖、還沒完工的師傅都要按「我看過新版」。'
          }
          onChange={onTagsChange}
        />
      )}
      <label className="checkbox">
        <input type="checkbox" checked={!affectsCrews} onChange={(e) => onAffectsCrewsChange(!e.target.checked)} />
        不影響施工，師傅不用重看
      </label>
    </>
  )
}
