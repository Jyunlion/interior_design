import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import type { Selection } from '../../api/types.ts'
import { optionLetter } from '../../lib/format.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { selectionPath } from '../../lib/selections.ts'
import { seenText, specMissing } from '../../lib/shopTag.ts'
import { orderedText, type WalkItem } from '../../lib/showroom.ts'
import CameraButton from './CameraButton.tsx'
import TagEditor from './TagEditor.tsx'
import WaitingCandidate from './WaitingCandidate.tsx'

type Props = {
  item: WalkItem
  caseId: number
  stops: string[]
  withSpace: boolean
  busy: boolean
  shooting: ReactNode
  ready: () => boolean
  onPhoto: (photo: File) => void
  onChoose: (selection: Selection, chosen: boolean) => void
  onView: (photoId: number) => void
  onSaved: () => void
}

function Words({ selection, shop, onEdit }: { selection: Selection; shop: string; onEdit: () => void }) {
  const missing = specMissing(selection)
  const { seenAtShop: seen } = selection
  const shown = seenText(seen && { ...seen, vendor: seen.vendor === shop ? '' : seen.vendor })
  return (
    <button type="button" className="showroom-sample__label" aria-label={missing ? `補型號：${seenText(selection.seenAtShop) || '還沒寫價格'}` : `改標籤：${selection.spec}`} onClick={onEdit}>
      <strong className={missing ? 'showroom-sample__missing' : undefined}>{missing ? '補型號' : selection.spec}</strong>
      <span>{shown || '寫價格'}</span>
    </button>
  )
}

function WalkItemCard({ item, caseId, stops, withSpace, busy, shooting, ready, onPhoto, onChoose, onView, onSaved }: Props) {
  const [editing, setEditing] = useState(0)
  const { title, options, waiting, chosen, state } = item
  const edited = [...options, ...(chosen ? [chosen] : [])].find(({ id }) => id === editing)
  const shop = withSpace ? item.stop : ''
  const name = withSpace || !item.location ? title : item.item

  return (
    <li className={`showroom-item showroom-item--${state}`}>
      <div className="showroom-item__head">
        <h3>{name}</h3>
        {!shooting && <CameraButton label={state === 'unseen' ? '拍' : '再拍'} name={title} className={state === 'unseen' ? 'button--primary' : 'button--secondary'} ready={ready} onPhoto={onPhoto} />}
      </div>
      {chosen && (
        <div className="showroom-chosen">
          {chosen.photoIds.length > 0 && (
            <button type="button" className="showroom-chosen__photo" aria-label={`看大圖：${chosen.spec}`} onClick={() => onView(chosen.photoIds[0])}>
              <img src={thumbUrl(photoUrl(chosen.photoIds[0]))} alt="" />
            </button>
          )}
          <div className="showroom-chosen__words">
            <span className="showroom-chosen__mark">✓ {chosen.inPersonAt ? '當面選定' : '已定'}</span>
            <Words selection={chosen} shop={shop} onEdit={() => setEditing(chosen.id)} />
          </div>
          {chosen.inPersonUndo && (
            <button type="button" className="button button--quiet button--small" aria-label={`改回還沒選：${title}`} disabled={busy} onClick={() => onChoose(chosen, false)}>
              改回還沒選
            </button>
          )}
        </div>
      )}
      {item.ordered && <p className="showroom-item__ordered">{orderedText(item)}</p>}
      {shooting}
      {(options.length > 0 || waiting.length > 0) && (
        <ul className={`showroom-samples${options.length + waiting.length === 1 ? ' showroom-samples--one' : ''}`} aria-label={`${title}的候選`}>
          {waiting.map((draft) => (
            <WaitingCandidate key={draft.id} draft={draft} title={title} />
          ))}
          {options.map((option, index) => {
            const letter = options.length > 1 ? optionLetter(index) : ''
            return (
              <li key={option.id} className="showroom-sample">
                {option.photoIds.length > 0 ? (
                  <button type="button" className="showroom-sample__photo" aria-label={`看大圖：${title} ${letter}`} onClick={() => onView(option.photoIds[0])}>
                    <img src={screenUrl(photoUrl(option.photoIds[0]))} alt="" loading="lazy" />
                    {option.photoIds.length > 1 && <span aria-hidden="true">{option.photoIds.length} 張</span>}
                  </button>
                ) : (
                  <span className="showroom-sample__photo showroom-sample__photo--none">沒有照片</span>
                )}
                {letter && <b className="showroom-sample__letter">{letter}</b>}
                <Words selection={option} shop={shop} onEdit={() => setEditing(option.id)} />
                <button type="button" className="button button--secondary showroom-sample__pick" aria-label={`就這個，業主當面選定：${title} ${letter || option.spec}`} disabled={busy} onClick={() => onChoose(option, true)}>
                  就這個
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {edited && (
        <TagEditor
          key={edited.id}
          selection={edited}
          stops={stops}
          onCancel={() => setEditing(0)}
          onSaved={() => {
            setEditing(0)
            onSaved()
          }}
        />
      )}
      {options.length > 0 && (
        <Link className="showroom-item__more" to={selectionPath(caseId, options[0].id)} aria-label={`寫價差、刪掉候選：${title}`}>
          寫價差、刪掉候選 ›
        </Link>
      )}
    </li>
  )
}

export default WalkItemCard
