import { type KeyboardEvent, useContext, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import type { PunchItem } from '../../api/types.ts'
import { CaseDimensionsContext, drawPath, mayDraw } from '../../lib/caseDimensions.ts'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import { DimensionsContext } from '../../lib/dimensionContext.ts'
import { formatNearDate, formatNearDateTime } from '../../lib/format.ts'
import { mainPhotoOf, markOn } from '../../lib/photoMark.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { punchStateOf, punchStates } from '../../lib/punchBoard.ts'
import { useModalFocus } from '../../lib/useModalFocus.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import ErrorText from '../ErrorText.tsx'
import MarkedPhoto from '../MarkedPhoto.tsx'
import MeasuredPhotoLink from '../MeasuredPhotoLink.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import PlanSpotLink from '../plan/PlanSpotLink.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import PunchForm from './PunchForm.tsx'
import { punchApi } from '../../api/punch.ts'
import { photoUrl } from '../../api/fileUrls.ts'

type Props = { caseId: number; item: PunchItem; run: (action: () => Promise<unknown>) => Promise<boolean>; error: string; onEdit: () => void; onClose: () => void }

const stateBadges = { reported: 'badge--warning', open: '', passed: 'badge--paid' }

function PunchDetail({ caseId, item, run, error, onEdit, onClose }: Props) {
  const [editing, setEditing] = useState(false)
  const sheet = useRef<HTMLDivElement>(null)
  const opener = useRef(document.activeElement as HTMLElement | null)
  const single = useSingleRun()
  const { fixReport: report, recheck } = item
  const state = punchStateOf(item)
  const place = [item.location, item.trade].filter(Boolean).join('・') || '未填位置'
  const mainPhoto = mainPhotoOf(item)
  const dimensions = useContext(CaseDimensionsContext)
  const measured = useContext(DimensionsContext)
  const others = item.photoIds.filter((id) => id !== mainPhoto)
  useModalFocus(sheet, opener, editing)

  function startEditing() {
    onEdit()
    setEditing(true)
  }

  const { menu, confirm } = useRowMenu({
    subject: `缺失「${item.description}」`,
    actions: [{ label: '編輯', onSelect: startEditing }],
    remove: {
      label: `缺失「${item.description}」`,
      consequence: `${item.fromClient ? '這是業主圈的，會回到「業主圈的」等你回覆' : '業主的驗收連結也不會再列出'}${report ? '，師傅回報的改善紀錄會一起刪除' : ''}。`,
      onDelete: () => deleteThenReload(run, () => punchApi.deletePunchItem(item.id))().then(onClose),
    },
  })

  const mark = (done: boolean) => void single.run(() => run(() => punchApi.setPunchItemFixed(item.id, done)))

  function closeOnEscape(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && event.currentTarget.contains(event.target as Node) && !event.nativeEvent.isComposing && !editing) {
      onClose()
    }
  }

  return createPortal(
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉缺失" tabIndex={-1} onClick={editing ? undefined : onClose} />
      <div ref={sheet} className="sheet punch-detail" role="dialog" aria-modal="true" aria-label={`缺失 ${item.description}`} onKeyDown={closeOnEscape}>
        <div className="punch-detail__head">
          <h2 className="sheet__title">{place}</h2>
          {!editing && (
            <button type="button" className="button button--quiet button--small" onClick={onClose}>
              關閉
            </button>
          )}
        </div>
        <ErrorText message={error} reveal />
        {editing ? (
          <PunchForm
            caseId={caseId}
            initial={item}
            submitLabel="儲存"
            onCancel={() => setEditing(false)}
            onSubmit={async (input) => {
              const saved = await run(() => punchApi.updatePunchItem(item.id, input))
              if (saved) {
                setEditing(false)
              }
              return saved
            }}
          />
        ) : (
          <>
            <p className="punch-detail__what">
              <strong className="pre-wrap">{item.description}</strong>
              <span className={`badge ${stateBadges[state]}`}>{punchStates[state]}</span>
            </p>
            {item.fromClient && <p className="hint">業主圈的</p>}
            {recheck?.note && state !== 'passed' && (
              <p className="hint">
                {formatNearDate(recheck.at)} 複驗：{recheck.note}
              </p>
            )}
            {(mainPhoto || report) && (
              <div className="punch-detail__photos">
                {mainPhoto && (
                  <figure>
                    {measured.linesOf(mainPhoto).length > 0 ? (
                      <MeasuredPhotoLink photoId={mainPhoto} srcFor={photoUrl} src={screenUrl(photoUrl(mainPhoto))} alt={`${item.location} 缺失照片`} mark={markOn(item, mainPhoto)} />
                    ) : (
                      <a href={photoUrl(mainPhoto)} target="_blank" rel="noreferrer">
                        <MarkedPhoto src={screenUrl(photoUrl(mainPhoto))} alt={`${item.location} 缺失照片`} mark={markOn(item, mainPhoto)} />
                      </a>
                    )}
                    {mayDraw(dimensions, mainPhoto) && (
                      <Link className="button button--quiet button--small" to={drawPath(caseId, mainPhoto, item.location)}>
                        標尺寸
                      </Link>
                    )}
                    <PhotoLinks ids={others} srcFor={photoUrl} alt={`${item.location} 缺失照片`} />
                  </figure>
                )}
                {report && (
                  <figure>
                    {report.photoIds.map((id) => (
                      <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
                        <MarkedPhoto src={screenUrl(photoUrl(id))} alt={`${item.location} 改善後照片`} />
                      </a>
                    ))}
                    <figcaption className="hint">
                      {report.by} 於 {formatNearDateTime(report.at)} 回報已改善{report.note && `：${report.note}`}
                    </figcaption>
                  </figure>
                )}
              </div>
            )}
            {state === 'passed' && item.fixedAt && <p className="hint">{formatNearDate(item.fixedAt)} 改善完成</p>}
            {confirm}
            <div className="punch-detail__actions">
              {menu}
              <PlanSpotLink kind="punch" id={item.id} name={`缺失 ${item.description}`} look="button" />
              {state === 'reported' && (
                <button type="button" className="button button--secondary" disabled={single.busy} onClick={() => mark(false)}>
                  還要改
                </button>
              )}
              <button type="button" className={`button ${state === 'passed' ? 'button--secondary' : 'button--primary'}`} disabled={single.busy} onClick={() => mark(state !== 'passed')}>
                {state === 'passed' ? '重新列為待改善' : state === 'reported' ? '通過' : '已改善'}
              </button>
            </div>
          </>
        )}
      </div>
    </>,
    document.body,
  )
}

export default PunchDetail
