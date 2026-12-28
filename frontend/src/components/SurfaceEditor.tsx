import { type FormEvent, useRef, useState } from 'react'
import type { SurfaceInput, SurfaceSchedule } from '../api/types.ts'
import { nearChoices } from '../lib/surfaceSuggestions.ts'
import { basisText, finishDraft, type FinishDraft, maxSurfacePart, maxSurfaceParts, partRaw, partsProblem, quoteText, readDraft, scheduleRooms, sizeText, surfaceInputs, surfaceLabels, type SurfaceView, undeductedText, withWaste } from '../lib/surfaces.ts'
import { differs, useUnsavedEdit } from '../lib/unsavedEdits.ts'
import { useListDraft } from '../lib/useListDraft.ts'
import { useUndoableRemoval } from '../lib/useUndoableRemoval.ts'
import ErrorText from './ErrorText.tsx'
import SurfaceMaterialFields from './SurfaceMaterialFields.tsx'
import UndoNotice from './UndoNotice.tsx'

type Props = { surface: SurfaceView; schedule: SurfaceSchedule; onSave: (surfaces: SurfaceInput[]) => Promise<boolean>; onDone: () => void }

type Draft = { main: FinishDraft; parts: FinishDraft[]; alsoIn: string[] }

function SurfaceEditor({ surface: view, schedule, onSave, onDone }: Props) {
  const { space, surface, gross } = view
  const label = surfaceLabels[surface]
  const [opened] = useState<Draft>(() => ({ main: finishDraft(view.main.finish), parts: view.parts.map(({ finish }) => finishDraft(finish)), alsoIn: [] }))
  const { draft, change: setDraft, isLatest } = useListDraft(opened)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const near = new Set(nearChoices(schedule.choices, space, surface).map(({ id }) => id))
  const others = scheduleRooms(schedule).filter((room) => room.space !== space && room.measured)
  const replaced = others.flatMap((room) => {
    const now = room.surfaces.find((other) => other.surface === surface)?.main
    return draft.alsoIn.includes(room.space) && now?.finish ? [`${room.space}（${now.title || '不做'}）`] : []
  })

  const divided = draft.parts.reduce((sum, part) => sum + partRaw(readDraft(part), surface), 0)
  const net = gross === null ? null : Math.max(0, gross - divided)

  function change(next: Partial<Draft>) {
    setDraft({ ...draft, ...next })
    setError('')
  }

  const removal = useUndoableRemoval(draft.parts, (parts) => change({ parts }))

  function changePart(changed: FinishDraft) {
    change({ parts: draft.parts.map((part) => (part.key === changed.key ? changed : part)) })
  }

  function toggleRoom(room: string) {
    change({ alsoIn: draft.alsoIn.includes(room) ? draft.alsoIn.filter((other) => other !== room) : [...draft.alsoIn, room] })
  }

  async function save(): Promise<boolean> {
    const problem = partsProblem(draft.parts, surface)
    if (problem) {
      setError(problem)
      return false
    }
    setBusy(true)
    const saved = await onSave(surfaceInputs(schedule, space, surface, readDraft(draft.main), draft.parts.map(readDraft), draft.alsoIn))
    setBusy(false)
    if (saved && isLatest(draft)) {
      onDone()
    }
    return saved
  }

  useUnsavedEdit({ dirty: differs(draft, opened), what: `${space}${label}`, save, element: form })

  function submit(event: FormEvent) {
    event.preventDefault()
    void save()
  }

  const measured = schedule.rooms.filter(({ name }) => name === space)
  const undeducted = undeductedText(measured, surface)

  return (
    <form ref={form} className="need-panel stack" aria-label={`${space}${label}`} onSubmit={submit}>
      {gross === null ? (
        <p className="text-warning">{view.missing}，先選材料也可以，量好就會算出來。</p>
      ) : (
        <p className="surface-sum" aria-live="polite">
          <span>整面 {sizeText(gross, surface)}</span>
          <span className="muted">{basisText(measured, surface)}</span>
          {undeducted && <span className="text-warning">{undeducted}</span>}
          {divided > 0 && <span>扣掉分出去的 {quoteText(divided, surface)}，剩 {quoteText(net ?? 0, surface)}</span>}
          {divided > gross && <span className="text-warning">分出去的比整面還大，請檢查尺寸</span>}
          {draft.main.wastePercent > 0 && <span>加損耗 {draft.main.wastePercent}%，共 {quoteText(withWaste(net ?? 0, draft.main.wastePercent), surface)}</span>}
        </p>
      )}
      <SurfaceMaterialFields value={draft.main} choices={schedule.choices} near={near} of={label} onChange={(main) => change({ main })} />
      {draft.parts.map((part) => (
        <fieldset key={part.key} className="surface-part">
          <legend>{part.part.trim() || '分出來的一塊'}</legend>
          <label className="field">
            <span>哪一塊</span>
            <input className="input" maxLength={maxSurfacePart} value={part.part} placeholder={surface === 'floor' ? '例：玄關落塵區' : '例：主牆、衣櫃後面'} onChange={(event) => changePart({ ...part, part: event.target.value })} />
          </label>
          <div className="surface-part__size">
            <label className="field">
              <span>{surface === 'skirting' ? '長度 cm' : '寬 cm'}</span>
              <input className="input" inputMode="numeric" maxLength={5} value={part.width} onChange={(event) => changePart({ ...part, width: event.target.value })} />
            </label>
            {surface !== 'skirting' && (
              <label className="field">
                <span>{surface === 'wall' ? '高 cm' : '長 cm'}</span>
                <input className="input" inputMode="numeric" maxLength={5} value={part.height} onChange={(event) => changePart({ ...part, height: event.target.value })} />
              </label>
            )}
          </div>
          <SurfaceMaterialFields value={part} choices={schedule.choices} near={near} of="這一塊" onChange={changePart} />
          <button type="button" className="button button--danger-text button--small" onClick={() => removal.remove(part, part.part.trim() || '分出來的一塊')}>
            不分出這一塊
          </button>
        </fieldset>
      ))}
      <UndoNotice removal={removal} />
      {draft.parts.length < maxSurfaceParts && (
        <button type="button" className="button button--secondary button--small" onClick={() => change({ parts: [...draft.parts, finishDraft()] })}>
          ＋ 分出一塊（別的材料，或不用做）
        </button>
      )}
      {others.length > 0 && (
        <>
          <p className="surface-label">{label}也一樣的空間</p>
          <div className="chip-row" role="group" aria-label={`${label}也一樣的空間`}>
            {others.map((room) => (
              <button key={room.space} type="button" className={`chip-link${draft.alsoIn.includes(room.space) ? ' chip-link--active' : ''}`} aria-pressed={draft.alsoIn.includes(room.space)} onClick={() => toggleRoom(room.space)}>
                {room.space}
              </button>
            ))}
          </div>
          {replaced.length > 0 && <p className="hint text-warning">會換掉原本的：{replaced.join('、')}</p>}
        </>
      )}
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onDone}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          儲存
        </button>
      </div>
    </form>
  )
}

export default SurfaceEditor
