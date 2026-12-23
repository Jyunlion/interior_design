import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { api, errorMessage, photoUrl, thumbUrl } from '../../api/client.ts'
import type { BeforeAfterPair, BeforeAfterPairInput, Case, CaseBeforeAfter as CaseBeforeAfterData, PairablePhoto } from '../../api/types.ts'
import { groupPairablePhotos, maxBeforeAfterPairs, maxSpaceLength, movedIds, spaceChips } from '../../lib/beforeAfter.ts'
import { formatDay } from '../../lib/schedule.ts'
import { useLatestRequest } from '../../lib/useLatestRequest.ts'
import ErrorText from '../ErrorText.tsx'

type Side = 'before' | 'after'
type Draft = {
  space: string
  beforePhotoId: number | null
  afterPhotoId: number | null
}

const sideLabels: Record<Side, string> = { before: '施工前', after: '完工後' }
const emptyDraft: Draft = {
  space: '',
  beforePhotoId: null,
  afterPhotoId: null,
}

function PhotoPicker({
  side,
  photos,
  selected,
  onPick,
  onClose,
}: {
  side: Side
  photos: PairablePhoto[]
  selected: number | null
  onPick: (id: number) => void
  onClose: () => void
}) {
  const groups = groupPairablePhotos(photos)
  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉選照片" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={`選${sideLabels[side]}照片`}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">選{sideLabels[side]}照片</h2>
          <button type="button" className="button button--secondary button--small" onClick={onClose}>
            關閉
          </button>
        </div>
        {groups.length === 0 && <p className="hint">這個案件還沒有照片。先在施工日誌、驗收缺失或師傅完工回報加照片。</p>}
        {groups.map((group) => (
          <section key={group.source} className="stack">
            <h3 className="section-title">{group.label}</h3>
            {group.days.map((day) => (
              <div key={day.day} className="stack">
                <span className="muted">{formatDay(day.day)}</span>
                <div className="photo-grid photo-pick-grid">
                  {day.photos.map((photo) => (
                    <button
                      key={photo.id}
                      type="button"
                      className={`photo-pick${photo.id === selected ? ' photo-pick--selected' : ''}`}
                      aria-pressed={photo.id === selected}
                      aria-label={`${photo.label} ${formatDay(day.day)} 照片 ${photo.id}`}
                      onClick={() => onPick(photo.id)}
                    >
                      <img src={thumbUrl(photoUrl(photo.id))} alt="" loading="lazy" />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>
    </>
  )
}

function PairForm({
  initial,
  photos,
  onSave,
  onCancel,
}: {
  initial: Draft
  photos: PairablePhoto[]
  onSave: (input: BeforeAfterPairInput) => Promise<void>
  onCancel: () => void
}) {
  const [draft, setDraft] = useState(initial)
  const [picking, setPicking] = useState<Side | null>(null)
  const [busy, setBusy] = useState(false)
  const ready = draft.space.trim() !== '' && draft.beforePhotoId !== null && draft.afterPhotoId !== null && draft.beforePhotoId !== draft.afterPhotoId

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!ready || draft.beforePhotoId === null || draft.afterPhotoId === null) {
      return
    }
    setBusy(true)
    await onSave({
      space: draft.space.trim(),
      beforePhotoId: draft.beforePhotoId,
      afterPhotoId: draft.afterPhotoId,
    })
    setBusy(false)
  }

  const photoOf = (side: Side) => (side === 'before' ? draft.beforePhotoId : draft.afterPhotoId)
  return (
    <form className="before-after-form stack" onSubmit={handleSubmit}>
      <div className="chip-row" role="group" aria-label="常用空間">
        {spaceChips.map((chip) => (
          <button
            key={chip}
            type="button"
            className={`chip-link${draft.space === chip ? ' chip-link--active' : ''}`}
            aria-pressed={draft.space === chip}
            onClick={() => setDraft((current) => ({ ...current, space: chip }))}
          >
            {chip}
          </button>
        ))}
      </div>
      <label className="field">
        <span>空間</span>
        <input
          className="input"
          value={draft.space}
          maxLength={maxSpaceLength}
          required
          placeholder="例：客廳、主臥、浴室"
          onChange={(e) => setDraft((current) => ({ ...current, space: e.target.value }))}
        />
      </label>
      <div className="before-after-pick">
        {(['before', 'after'] as Side[]).map((side) => {
          const id = photoOf(side)
          return (
            <button
              key={side}
              type="button"
              className="before-after-pick__slot"
              onClick={() => setPicking(side)}
              aria-label={`${id ? '更換' : '選'}${sideLabels[side]}照片`}
            >
              {id ? <img src={thumbUrl(photoUrl(id))} alt="" /> : <span className="before-after-pick__empty">＋</span>}
              <span>{sideLabels[side]}</span>
            </button>
          )
        })}
      </div>
      {draft.beforePhotoId !== null && draft.beforePhotoId === draft.afterPhotoId && <p className="text-danger">施工前和完工後要選不同的照片。</p>}
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy || !ready}>
          儲存
        </button>
      </div>
      {picking && (
        <PhotoPicker
          side={picking}
          photos={photos}
          selected={photoOf(picking)}
          onPick={(id) => {
            setDraft((current) => (picking === 'before' ? { ...current, beforePhotoId: id } : { ...current, afterPhotoId: id }))
            setPicking(null)
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </form>
  )
}

type RowProps = {
  pair: BeforeAfterPair
  readOnly: boolean
  first: boolean
  last: boolean
  onMove: (delta: -1 | 1) => void
  onEdit: () => void
  onDelete: () => void
}

function PairRow({ pair, readOnly, first, last, onMove, onEdit, onDelete }: RowProps) {
  const [confirming, setConfirming] = useState(false)
  return (
    <li className="group__item stack">
      <span className="group__title">{pair.space}</span>
      <div className="before-after-pick">
        {(['before', 'after'] as Side[]).map((side) => (
          <figure key={side} className="before-after-pick__slot">
            <img src={thumbUrl(photoUrl(side === 'before' ? pair.beforePhotoId : pair.afterPhotoId))} alt={`${pair.space}${sideLabels[side]}`} loading="lazy" />
            <figcaption>{sideLabels[side]}</figcaption>
          </figure>
        ))}
      </div>
      {!readOnly && (
        <div className="button-row">
          <button type="button" className="button button--quiet button--small" disabled={first} aria-label={`上移：${pair.space}`} onClick={() => onMove(-1)}>
            上移
          </button>
          <button type="button" className="button button--quiet button--small" disabled={last} aria-label={`下移：${pair.space}`} onClick={() => onMove(1)}>
            下移
          </button>
          <button type="button" className="button button--quiet button--small" aria-label={`修改：${pair.space}`} onClick={onEdit}>
            修改
          </button>
          {confirming ? (
            <button type="button" className="button button--danger-text button--small" onClick={onDelete}>
              確定刪除「{pair.space}」
            </button>
          ) : (
            <button type="button" className="button button--danger-text button--small" aria-label={`刪除：${pair.space}`} onClick={() => setConfirming(true)}>
              刪除
            </button>
          )}
        </div>
      )}
    </li>
  )
}

function CaseBeforeAfter({ caseData }: { caseData: Case }) {
  const [data, setData] = useState<CaseBeforeAfterData | null>(null)
  const [editing, setEditing] = useState<{
    id: number | null
    draft: Draft
  } | null>(null)
  const [error, setError] = useState('')
  const startRequest = useLatestRequest()

  const load = useCallback(() => {
    const isLatest = startRequest()
    api
      .listBeforeAfter(caseData.id)
      .then((loaded) => {
        if (isLatest()) {
          setData(loaded)
          setError('')
        }
      })
      .catch((failure) => isLatest() && setError(errorMessage(failure)))
  }, [caseData.id, startRequest])

  useEffect(load, [load])

  async function run(action: () => Promise<unknown>) {
    try {
      await action()
      setEditing((current) => (current === editing ? null : current))
      setError('')
      load()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  if (!data) {
    return <ErrorText message={error} />
  }
  const ids = data.pairs.map((pair) => pair.id)
  const full = data.pairs.length >= maxBeforeAfterPairs
  const editingId = editing?.id ?? null
  return (
    <section className="before-after stack" aria-labelledby="before-after-heading">
      <div className="row">
        <h2 id="before-after-heading" className="section-title">
          前後對照
          {data.pairs.length > 0 && <span className="muted"> {data.pairs.length} 組</span>}
        </h2>
        {!editing && !caseData.archivedAt && !full && (
          <button type="button" className="button button--quiet button--small" onClick={() => setEditing({ id: null, draft: emptyDraft })}>
            ＋ 新增一組
          </button>
        )}
      </div>
      {data.pairs.length === 0 && !editing && (
        <p className="hint">挑同一個空間的施工前和完工照片配成一組。只有放進對照的照片業主才看得到。</p>
      )}
      {full && <p className="hint">最多 {maxBeforeAfterPairs} 組，要再加請先刪掉一組。</p>}
      {editing && editingId === null && (
        <PairForm
          initial={editing.draft}
          photos={data.photos}
          onSave={(input) => run(() => api.createBeforeAfter(caseData.id, input))}
          onCancel={() => setEditing(null)}
        />
      )}
      {data.pairs.length > 0 && (
        <ul className="group">
          {data.pairs.map((pair, index) =>
            editingId === pair.id && editing ? (
              <li key={pair.id} className="group__item">
                <PairForm
                  initial={editing.draft}
                  photos={data.photos}
                  onSave={(input) => run(() => api.updateBeforeAfter(pair.id, input))}
                  onCancel={() => setEditing(null)}
                />
              </li>
            ) : (
              <PairRow
                key={pair.id}
                pair={pair}
                readOnly={Boolean(caseData.archivedAt)}
                first={index === 0}
                last={index === data.pairs.length - 1}
                onMove={(delta) => void run(() => api.reorderBeforeAfter(caseData.id, movedIds(ids, pair.id, delta)))}
                onEdit={() =>
                  setEditing({
                    id: pair.id,
                    draft: {
                      space: pair.space,
                      beforePhotoId: pair.beforePhotoId,
                      afterPhotoId: pair.afterPhotoId,
                    },
                  })
                }
                onDelete={() => void run(() => api.deleteBeforeAfter(pair.id))}
              />
            ),
          )}
        </ul>
      )}
      <ErrorText message={error} />
    </section>
  )
}

export default CaseBeforeAfter
