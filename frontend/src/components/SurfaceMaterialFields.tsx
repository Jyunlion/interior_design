import { useId, useState } from 'react'
import type { SurfaceChoice } from '../api/types.ts'
import SeenBy from './SeenBy.tsx'
import { choiceSpec, choiceTitle, type FinishDraft, maxSurfaceMaterial, wasteChoices } from '../lib/surfaces.ts'

type Props = { value: FinishDraft; choices: SurfaceChoice[]; near: Set<number>; of: string; onChange: (value: FinishDraft) => void }

function SurfaceMaterialFields({ value, choices, near, of, onChange }: Props) {
  const [writing, setWriting] = useState(value.material !== '')
  const id = useId()
  const close = choices.filter((choice) => near.has(choice.id))
  const others = choices.filter((choice) => !near.has(choice.id))

  function pick(change: Partial<FinishDraft>, own = false) {
    setWriting(own)
    onChange({ ...value, selectionId: 0, material: '', skipped: false, ...change })
  }

  return (
    <>
      <p id={id} className="surface-label">
        {of}用什麼
      </p>
      <div className="surface-picks" role="group" aria-labelledby={id}>
        {close.map((choice) => (
          <button key={choice.id} type="button" className={`chip-link${value.selectionId === choice.id ? ' chip-link--active' : ''}`} aria-pressed={value.selectionId === choice.id} onClick={() => pick({ selectionId: choice.id })}>
            <span>
              {choiceTitle(choice)}・{choiceSpec(choice)}
            </span>
          </button>
        ))}
        <button type="button" className={`chip-link${writing ? ' chip-link--active' : ''}`} aria-pressed={writing} onClick={() => pick({}, true)}>
          自己寫
        </button>
        <button type="button" className={`chip-link${value.skipped ? ' chip-link--active' : ''}`} aria-pressed={value.skipped} onClick={() => pick({ skipped: !value.skipped, wastePercent: 0 })}>
          不做
        </button>
      </div>
      {others.length > 0 && (
        <label className="field">
          <span>其他選材</span>
          <select className="input" value={others.some((choice) => choice.id === value.selectionId) ? value.selectionId : 0} onChange={(event) => pick({ selectionId: Number(event.target.value) })}>
            <option value={0}>沒有選</option>
            {others.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choiceTitle(choice)}・{choiceSpec(choice)}
              </option>
            ))}
          </select>
        </label>
      )}
      {writing && (
        <label className="field">
          <span>
            材料或色號
            <SeenBy who="me" />
          </span>
          <input className="input" maxLength={maxSurfaceMaterial} value={value.material} placeholder="例：得利 A123 百合白" enterKeyHint="done" onChange={(event) => onChange({ ...value, material: event.target.value })} />
        </label>
      )}
      {!value.skipped && (
        <>
          <p id={`${id}-waste`} className="surface-label">
            損耗（裁切會浪費的量）
          </p>
          <div className="surface-wastes" role="group" aria-labelledby={`${id}-waste`}>
            {[...new Set([...wasteChoices, value.wastePercent])].map((percent) => (
              <button key={percent} type="button" className={`chip-link${value.wastePercent === percent ? ' chip-link--active' : ''}`} aria-pressed={value.wastePercent === percent} onClick={() => onChange({ ...value, wastePercent: percent })}>
                {percent === 0 ? '不加' : `${percent}%`}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  )
}

export default SurfaceMaterialFields
