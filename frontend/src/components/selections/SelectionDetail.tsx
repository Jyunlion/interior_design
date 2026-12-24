import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { api, photoUrl } from '../../api/client.ts'
import type { SelectionTakeBack } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { isOpenPlace, placeStateLabels, type MaterialPlace } from '../../lib/materialWall.ts'
import { materialOrderDatesLine, materialOrdersAnchor, materialOrderWarningLines } from '../../lib/materialOrders.ts'
import { answerText, changeOrderText } from '../../lib/selectionHistory.ts'
import { emptySelection, openPriceNote, optionLetter, selectionAnchor } from '../../lib/selections.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'
import SelectionDecideBy from '../case/SelectionDecideBy.tsx'
import TakenBackAnswers from '../case/TakenBackAnswers.tsx'
import OpenedForm from '../OpenedForm.tsx'
import OrderSelectionNote from '../OrderSelectionNote.tsx'
import PlanSpotLink from '../plan/PlanSpotLink.tsx'
import PhotoViewer from '../present/PhotoViewer.tsx'
import EarlierOption from './EarlierOption.tsx'
import SelectionForm from './SelectionForm.tsx'
import SelectionOption, { type OptionActions } from './SelectionOption.tsx'
import SelectionTradeEditor from './SelectionTradeEditor.tsx'

type Props = OptionActions & {
  place: MaterialPlace
  linkedId: number
  addAsked: number
  missingTrade: Map<number, string>
  takeBacks: SelectionTakeBack[]
  crewSupplied: number[]
  saved: { id: number; text: string } | null
  onAdded: (id: number) => void
  onJump: (anchor: string) => void
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="place-fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function useAdding(asked: number) {
  const [answered, setAnswered] = useState(asked)
  const [adding, setAdding] = useState(asked > 0)
  if (asked !== answered) {
    setAnswered(asked)
    setAdding(asked > 0 || adding)
  }
  return [adding, setAdding] as const
}

function SelectionDetail({ place, linkedId, addAsked, missingTrade, takeBacks, crewSupplied, saved, onAdded, onJump, ...actions }: Props) {
  const { run, scheduled, suggest, tradeNeeds, taxRate, onChoose, onDeleted } = actions
  const { current, earlier, title, state, orders } = place
  const [adding, setAdding] = useAdding(addAsked)
  const [editingTrade, setEditingTrade] = useState(false)
  const [below, setBelow] = useState<HTMLElement | null>(null)
  const viewing = usePhotoViewing()
  const [first] = current
  const { id, caseId, location, item, trade } = first
  const today = todayInTaipei()
  const choosing = state === 'choosing'
  const open = isOpenPlace(place)
  const confirmed = first.status === 'confirmed'
  const several = current.length > 1
  const letterOf = (index: number) => (several && index >= 0 ? `選項 ${optionLetter(index)}` : '')
  const photos = [...current, ...earlier].flatMap((option) => option.photoIds.map((photoId) => viewerPhoto(photoId, option.spec, title, letterOf(current.indexOf(option)), option.spec)))
  const viewed = photos.findIndex((photo) => photo.item.id === viewing.viewed)
  const compared = { price: several && current.some(({ priceDelta }) => typeof priceDelta === 'number'), lead: several && current.some(({ leadDays }) => leadDays !== undefined) }
  const untraded = current.find((option) => missingTrade.has(option.id))
  const suggested = untraded && missingTrade.get(untraded.id)
  const suppliedId = crewSupplied.find((supplied) => current.some((option) => option.id === supplied))
  const comments = [...new Set(current.map(({ clientComment }) => clientComment).filter(Boolean))]
  const priceNote = confirmed && !first.changeOrderId ? openPriceNote(first) : ''

  useEffect(() => {
    document.getElementById(selectionAnchor(linkedId))?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
  }, [linkedId])

  return (
    <>
      <ul className={`options options--${Math.min(current.length, 3)}`} aria-label={`${title}的選項`}>
        {current.map((selection, index) => (
          <SelectionOption key={selection.id} {...actions} selection={selection} label={letterOf(index)} compared={compared} saved={saved?.id === selection.id ? saved.text : ''} below={below} onView={viewing.open} />
        ))}
      </ul>
      <div ref={setBelow} className="options-below" />
      <div className="stack">
        <p className={`place-state${open ? ' place-state--open' : ''}`}>{first.inPersonAt ? `${placeStateLabels[state]}・當面選定` : placeStateLabels[state]}</p>
        {comments.map((comment) => (
          <p key={comment} className="selection-comment pre-wrap">
            業主說：{comment}
          </p>
        ))}
        {choosing && first.decision && <SelectionDecideBy title={title} decision={first.decision} onSave={(day, leadDays) => run(() => api.setSelectionDecideBy(id, day, leadDays))} />}
        {open && !adding && (
          <button type="button" className={`button button--block ${choosing ? 'button--secondary' : 'button--primary'}`} onClick={() => setAdding(true)}>
            {choosing ? '加一個選項' : '補新選項'}
          </button>
        )}
        {adding && (
          <OpenedForm label="新增選項">
            <SelectionForm
              caseId={caseId}
              initial={{ ...emptySelection, location, item, trade }}
              taxRate={taxRate}
              submitLabel="加入選項"
              setsDeadline
              scheduled={scheduled}
              suggest={suggest}
              tradeNeeds={tradeNeeds}
              onCancel={() => setAdding(false)}
              onSubmit={(filled) => run(async () => onAdded((await api.createSelection(caseId, filled)).id))}
              onDone={() => setAdding(false)}
            />
          </OpenedForm>
        )}
        <dl className="place-facts">
          {answerText(first) && (
            <Fact label="回覆">
              {answerText(first)}
              {first.inPersonUndo && (
                <button type="button" className="button button--quiet button--small" aria-label={`改回待確認：${title}`} onClick={() => onChoose(first, false)}>
                  改回待確認
                </button>
              )}
            </Fact>
          )}
          {priceNote && (
            <Fact label="價差">
              {priceNote}
              {first.priceSettled && (
                <button type="button" className="button button--quiet button--small" aria-label={`改成要開變更單：${title}`} onClick={() => void run(() => api.settleSelectionPrices(caseId, [id], false))}>
                  改成要開
                </button>
              )}
            </Fact>
          )}
          {first.changeOrderId && (
            <Fact label="價差">
              <Link to={`/change-orders/${first.changeOrderId}`}>{changeOrderText(first)}</Link>
            </Fact>
          )}
          {(place.trade || confirmed || untraded) && !editingTrade && (
            <Fact label="工種">
              {place.trade || <span className="muted">沒設</span>}
              {untraded && (
                <button type="button" className="button button--secondary button--small" onClick={() => void run(() => api.setSelectionTrade(untraded.id, { trade: suggested ?? '' }))}>
                  設為{suggested}
                </button>
              )}
              {confirmed && (
                <button type="button" className="button button--quiet button--small" onClick={() => setEditingTrade(true)}>
                  {place.trade ? '改工種' : untraded ? '其他工種' : '選工種'}
                </button>
              )}
            </Fact>
          )}
          {suppliedId !== undefined && (
            <Fact label="叫料">
              師傅自備
              <button type="button" className="button button--quiet button--small" aria-label={`改成要訂：${title}`} onClick={() => void run(() => api.setSelectionsCrewSupplied(caseId, [suppliedId], false))}>
                改成要訂
              </button>
            </Fact>
          )}
          {orders.map((order) => (
            <Fact key={order.id} label="下訂">
              <span className="place-fact__order">
                {[order.vendor, materialOrderDatesLine(order)].filter(Boolean).join('・')}
                {!order.arrivedOn &&
                  materialOrderWarningLines(order, today).map((line) => (
                    <span key={line} className="text-danger">
                      {line}
                    </span>
                  ))}
                <OrderSelectionNote order={order} />
              </span>
              <button type="button" className="button button--quiet button--small" onClick={() => onJump(materialOrdersAnchor)}>
                看下訂
              </button>
            </Fact>
          ))}
        </dl>
        {editingTrade && <SelectionTradeEditor selection={first} scheduled={scheduled} suggest={suggest} run={run} onClose={() => setEditingTrade(false)} />}
        {(confirmed || choosing) && <PlanSpotLink kind="selection" id={id} name={title} look="button" />}
        <TakenBackAnswers takeBacks={takeBacks} />
        {earlier.length > 0 && (
          <section className="earlier" aria-label="之前的選項">
            <h3>之前的選項</h3>
            <ul>
              {earlier.map((selection) => (
                <EarlierOption key={selection.id} selection={selection} run={run} onDeleted={onDeleted} onView={viewing.open} />
              ))}
            </ul>
          </section>
        )}
      </div>
      {viewed >= 0 && <PhotoViewer photos={photos} start={viewed} photoSrc={photoUrl} onClose={viewing.close} />}
    </>
  )
}

export default SelectionDetail
