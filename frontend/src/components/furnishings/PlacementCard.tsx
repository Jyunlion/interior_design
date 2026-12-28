import { useState } from 'react'
import type { Furnishing, FurnishingPlacement } from '../../api/types.ts'
import { namesText, placementNote, placementText, type BlockGroup } from '../../lib/furnishings.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'

type DayFormProps = { placement: FurnishingPlacement; onSave: (day: string) => Promise<boolean>; onClose: () => void }

function DayForm({ placement, onSave, onClose }: DayFormProps) {
  const [day, setDay] = useState(placement.fixed ? placement.on : '')
  const [busy, setBusy] = useState(false)

  async function store(next: string): Promise<boolean> {
    setBusy(true)
    const saved = await onSave(next)
    setBusy(false)
    return saved
  }

  const { form, submit } = useKeepTyping({ value: day, what: '擺場日', save: () => store(day) })
  return (
    <form
      ref={form}
      className="placement__form stack"
      aria-label="改擺場日"
      onSubmit={(event) => {
        void submit(event).then((saved) => saved && onClose())
      }}
    >
      <label className="field">
        <span>哪天擺場</span>
        <input className="input" type="date" required value={day} onChange={(event) => setDay(event.target.value)} />
      </label>
      {placement.shown && <p className="hint">業主的進度頁會跟著改。</p>}
      <div className="button-row button-row--split">
        {placement.fixed ? (
          <button type="button" className="button button--secondary" disabled={busy} onClick={() => void store('').then((saved) => saved && onClose())}>
            照工班排程
          </button>
        ) : (
          <button type="button" className="button button--secondary" disabled={busy} onClick={onClose}>
            取消
          </button>
        )}
        <button type="submit" className="button button--primary" disabled={busy}>
          儲存
        </button>
      </div>
    </form>
  )
}

type Props = {
  placement: FurnishingPlacement
  blocks: BlockGroup[]
  summary: { text: string; clear: boolean } | null
  undated: number
  archived: boolean
  onDay: (day: string) => Promise<boolean>
  onShow: (item: Furnishing) => void
  onDateClientItems: () => void
}

function PlacementCard({ placement, blocks, summary, undated, archived, onDay, onShow, onDateClientItems }: Props) {
  const [editing, setEditing] = useState(false)
  const note = placementNote(placement)
  return (
    <section className="placement" aria-label="擺場日">
      <div className="placement__day">
        <div className="group__main">
          <span className="placement__label">擺場日</span>
          <strong className={placement.on ? 'placement__date' : 'placement__date placement__date--open'}>{placementText(placement)}</strong>
          <span className={note.warning ? 'text-warning' : 'muted'}>{note.text}</span>
        </div>
        {!archived && !editing && (
          <button type="button" className="button button--secondary" onClick={() => setEditing(true)}>
            {placement.on ? '改日期' : '訂日期'}
          </button>
        )}
      </div>
      {editing && <DayForm placement={placement} onSave={onDay} onClose={() => setEditing(false)} />}
      {summary && (
        <div className="placement__blocks">
          <h2 className={summary.clear ? 'placement__count placement__count--clear' : 'placement__count'}>{summary.text}</h2>
          {blocks.length > 0 && (
            <ul>
              {blocks.map(({ kind, title, items, detail }) => (
                <li key={kind}>
                  <button type="button" className="placement__block" onClick={() => onShow(items[0])}>
                    <span className="placement__number">{items.length}</span>
                    <span className="group__main">
                      <span className="group__title">{[title, detail].filter(Boolean).join('，')}</span>
                      <span className="muted">{namesText(items)}</span>
                    </span>
                    <span className="chevron" aria-hidden="true">
                      ›
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {undated > 0 && !archived && (
            <button type="button" className="button button--secondary button--block" onClick={onDateClientItems}>
              業主的期限訂在擺場日前（{undated} 件）
            </button>
          )}
        </div>
      )}
    </section>
  )
}

export default PlacementCard
