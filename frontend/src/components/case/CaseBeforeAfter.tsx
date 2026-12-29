import { useCallback, useEffect, useState } from 'react'
import type { BeforeAfterPair, BeforeAfterPairInput, Case, CaseBeforeAfter as CaseBeforeAfterData, PairablePhoto } from '../../api/types.ts'
import { groupPairablePhotos, maxBeforeAfterPairs, maxSpaceLength, movedIds } from '../../lib/beforeAfter.ts'
import { useCaseRooms } from '../../lib/caseRooms.ts'
import { ownRoomsFirst } from '../../lib/roomOffers.ts'
import { roomOfSpace } from '../../lib/roomOfSpace.ts'
import { useLatestRequest } from '../../lib/useLatestRequest.ts'
import ErrorText from '../ErrorText.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { type RowKey, useRowEditors } from '../../lib/useRowEditors.ts'
import RowEditor from '../RowEditor.tsx'
import SeenBy from '../SeenBy.tsx'
import KeepPhoto, { KeepPhotoNotice } from '../KeepPhoto.tsx'
import { type KeptPhotos, useKeptPhotos } from '../../lib/useKeptPhotos.ts'
import { casePageApi } from '../../api/casePage.ts'
import { punchApi } from '../../api/punch.ts'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'
import { formatDay } from '../../lib/dateText.ts'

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
  isNew = false,
  caseId,
  photos,
  onSave,
  onCancel,
}: {
  initial: Draft
  isNew?: boolean
  caseId: number
  photos: PairablePhoto[]
  onSave: (input: BeforeAfterPairInput) => Promise<boolean>
  onCancel: () => void
}) {
  const { rooms } = useCaseRooms(caseId)
  const [draft, setDraft] = useState(initial)
  const [picking, setPicking] = useState<Side | null>(null)
  const [busy, setBusy] = useState(false)
  const ready = draft.space.trim() !== '' && draft.beforePhotoId !== null && draft.afterPhotoId !== null && draft.beforePhotoId !== draft.afterPhotoId

  const [opened] = useState(initial)

  async function store({ space, beforePhotoId, afterPhotoId }: Draft): Promise<boolean> {
    if (space.trim() === '' || beforePhotoId === null || afterPhotoId === null || beforePhotoId === afterPhotoId) {
      return false
    }
    setBusy(true)
    const saved = await onSave({ space: space.trim(), beforePhotoId, afterPhotoId })
    setBusy(false)
    return saved
  }

  const { form, submit } = useKeepTyping({ value: draft, what: `${draft.space.trim()}前後對照`, save: () => store(draft), undo: isNew ? undefined : () => store(opened) })

  const photoOf = (side: Side) => (side === 'before' ? draft.beforePhotoId : draft.afterPhotoId)
  return (
    <form ref={form} className="before-after-form stack" onSubmit={submit}>
      <div className="chip-row" role="group" aria-label="常用空間">
        {ownRoomsFirst(rooms).map((chip) => (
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
  kept: KeptPhotos
  readOnly: boolean
  first: boolean
  last: boolean
  onMove: (delta: -1 | 1) => void
  onEdit: () => void
  onDelete: () => void
}

function PairRow({ pair, kept, readOnly, first, last, onMove, onEdit, onDelete }: RowProps) {
  const [confirming, setConfirming] = useState(false)
  return (
    <li className="group__item stack reveal-row">
      <span className="group__title">{pair.space}</span>
      <div className="before-after-pick">
        {(['before', 'after'] as Side[]).map((side) => {
          const photoId = side === 'before' ? pair.beforePhotoId : pair.afterPhotoId
          const label = `${pair.space}${sideLabels[side]}`
          return (
            <figure key={side} className="before-after-pick__slot keep-photo-spot">
              <img src={thumbUrl(photoUrl(photoId))} alt={label} loading="lazy" />
              <KeepPhoto kept={kept} photoId={photoId} label={label} room={roomOfSpace(pair.space)} />
              <figcaption>{sideLabels[side]}</figcaption>
            </figure>
          )
        })}
      </div>
      <KeepPhotoNotice kept={kept} photoIds={[pair.beforePhotoId, pair.afterPhotoId]} />
      {!readOnly && (
        <div className={confirming ? undefined : 'reveal-cue reveal-cue--start'}>
          <div className={confirming ? 'button-row' : 'button-row reveal'}>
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
        </div>
      )}
    </li>
  )
}

function CaseBeforeAfter({ caseData }: { caseData: Case }) {
  const [data, setData] = useState<CaseBeforeAfterData | null>(null)
  const rows = useRowEditors()
  const [error, setError] = useState('')
  const startRequest = useLatestRequest()
  const kept = useKeptPhotos(caseData.id)

  const load = useCallback(() => {
    const isLatest = startRequest()
    casePageApi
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

  async function run(action: () => Promise<unknown>, row?: RowKey): Promise<boolean> {
    try {
      await action()
      if (row !== undefined) {
        rows.close(row)
      }
      setError('')
      load()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  if (!data) {
    return <ErrorText message={error} />
  }
  const ids = data.pairs.map((pair) => pair.id)
  const full = data.pairs.length >= maxBeforeAfterPairs
  const adding = rows.isOpen('new')
  if (data.pairs.length === 0 && caseData.archivedAt) {
    return null
  }
  return (
    <section className="before-after stack" aria-labelledby="before-after-heading">
      <div className="row">
        <h2 id="before-after-heading" className="section-title">
          前後對照
          {data.pairs.length > 0 && <span className="muted"> {data.pairs.length} 組</span>}
          <SeenBy who="client" />
        </h2>
        {data.pairs.length > 0 && !adding && !caseData.archivedAt && !full && (
          <button type="button" className="button button--quiet button--small" onClick={() => rows.open('new')}>
            ＋ 新增一組
          </button>
        )}
      </div>
      {data.pairs.length === 0 && !adding && (
        <button type="button" className="before-after-start" onClick={() => rows.open('new')}>
          <span className="before-after-pick">
            {Object.values(sideLabels).map((side) => (
              <span key={side} className="before-after-start__frame">
                {side}
              </span>
            ))}
          </span>
          <span className="before-after-start__add">＋ 新增一組</span>
        </button>
      )}
      {full && <p className="hint">最多 {maxBeforeAfterPairs} 組，要再加請先刪掉一組。</p>}
      <RowEditor rows={rows} row="new">
        <PairForm initial={emptyDraft} isNew caseId={caseData.id} photos={data.photos} onSave={(input) => run(() => punchApi.createBeforeAfter(caseData.id, input), 'new')} onCancel={() => rows.close('new')} />
      </RowEditor>
      {data.pairs.length > 0 && (
        <ul className="group">
          {data.pairs.map((pair, index) =>
            rows.isOpen(pair.id) ? (
              <li key={pair.id} className="group__item">
                <RowEditor rows={rows} row={pair.id}>
                  <PairForm
                    initial={{ space: pair.space, beforePhotoId: pair.beforePhotoId, afterPhotoId: pair.afterPhotoId }}
                    caseId={caseData.id}
                    photos={data.photos}
                    onSave={(input) => run(() => punchApi.updateBeforeAfter(pair.id, input), pair.id)}
                    onCancel={() => rows.close(pair.id)}
                  />
                </RowEditor>
              </li>
            ) : (
              <PairRow
                key={pair.id}
                pair={pair}
                kept={kept}
                readOnly={Boolean(caseData.archivedAt)}
                first={index === 0}
                last={index === data.pairs.length - 1}
                onMove={(delta) => void run(() => punchApi.reorderBeforeAfter(caseData.id, movedIds(ids, pair.id, delta)))}
                onEdit={() => rows.open(pair.id)}
                onDelete={() => void run(() => punchApi.deleteBeforeAfter(pair.id))}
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
