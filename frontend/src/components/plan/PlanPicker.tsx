import { useRef, useState } from 'react'
import type { DrawingPlan, PlanItem, PlanPinKind, PunchItemInput } from '../../api/types.ts'
import { planKinds } from '../../lib/planKinds.ts'
import { type Choice, choicesOf, itemName } from '../../lib/planPins.ts'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import PunchForm from '../case/PunchForm.tsx'
import PlanMark from './PlanMark.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import SeenBy from '../SeenBy.tsx'

type Props = {
  caseId: number
  plan: DrawingPlan
  kind: PlanPinKind
  busy: boolean
  onKind: (kind: PlanPinKind) => void
  onItem: (item: PlanItem) => void
  onNote: (note: string) => Promise<boolean>
  onDefect: (input: PunchItemInput) => Promise<boolean>
}

const emptyKinds: Record<PlanPinKind, string> = {
  outlet: '開關插座表還沒有項目。',
  cabinet: '櫃體表還沒有項目。',
  selection: '還沒有選材。',
  punch: '還沒有缺失。',
  photo: '施工日誌還沒有照片。',
  note: '',
}

function placedText({ item, here, elsewhere }: Choice): string {
  if (here > 0) {
    return here > 1 ? `標了 ${here} 處` : '標過了'
  }
  return elsewhere > 0 ? '標在別張圖' : item.done ? '已改善' : ''
}

export function NoteForm({ initial = '', busy, label, onSave }: { initial?: string; busy: boolean; label: string; onSave: (note: string) => Promise<boolean> }) {
  const [note, setNote] = useState(initial)
  const form = useRef<HTMLFormElement>(null)
  const text = note.trim()
  const save = useUnsavedEdit({ dirty: text !== initial, what: '圖上的備註', save: async () => text !== '' && !busy && onSave(text), element: form })
  return (
    <form
      ref={form}
      className="plan-note"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <label className="field">
        <span>
          備註
          <SeenBy who="me" />
        </span>
        <input className="input" maxLength={100} placeholder="例：樑下 238，冷氣管走這裡" value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      <button type="submit" className="button button--primary" disabled={busy || !text || text === initial}>
        {label}
      </button>
    </form>
  )
}

function ChoicePicture({ item }: { item: PlanItem }) {
  if (item.kind === 'photo') {
    return <img src={thumbUrl(photoUrl(item.id))} alt="" loading="lazy" />
  }
  if (item.kind !== 'punch') {
    return null
  }
  return item.photoId ? (
    <img className="plan-row__photo" src={thumbUrl(photoUrl(item.photoId))} alt="" loading="lazy" />
  ) : (
    <span className="plan-row__photo" aria-hidden="true">
      <PlanMark kind="punch" />
    </span>
  )
}

function PlanPicker({ caseId, plan, kind, busy, onKind, onItem, onNote, onDefect }: Props) {
  const [recording, setRecording] = useState(false)
  const choices = choicesOf(plan, kind)
  if (recording) {
    return (
      <PunchForm
        caseId={caseId}
        submitLabel="記下並標在這裡"
        onCancel={() => setRecording(false)}
        onSubmit={async (input) => {
          const recorded = await onDefect(input)
          if (recorded) {
            setRecording(false)
          }
          return recorded
        }}
      />
    )
  }
  return (
    <>
      <div className="plan-kinds" role="group" aria-label="種類">
        {planKinds.map((known) => (
          <button key={known.kind} type="button" className="plan-layer" aria-pressed={known.kind === kind} onClick={() => onKind(known.kind)}>
            <PlanMark kind={known.kind} />
            {known.label}
          </button>
        ))}
      </div>
      {kind === 'punch' && (
        <button type="button" className="button button--secondary button--block" disabled={busy} onClick={() => setRecording(true)}>
          ＋ 記新缺失
        </button>
      )}
      {kind === 'note' ? (
        <NoteForm busy={busy} label="標上備註" onSave={onNote} />
      ) : (
        <ul className={kind === 'photo' ? 'plan-photos' : 'plan-rows'}>
          {choices.map((choice) => (
            <li key={choice.item.id}>
              <button type="button" className="plan-row" disabled={busy} onClick={() => onItem(choice.item)}>
                <ChoicePicture item={choice.item} />
                <span className="plan-row__text">
                  <span className="plan-row__title">{kind === 'photo' ? choice.item.title : itemName(choice.item)}</span>
                  {choice.item.detail && <span className="muted">{choice.item.detail}</span>}
                </span>
                <span className="plan-row__placed">{placedText(choice)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {kind !== 'note' && choices.length === 0 && <p className="muted">{emptyKinds[kind]}</p>}
    </>
  )
}

export default PlanPicker
