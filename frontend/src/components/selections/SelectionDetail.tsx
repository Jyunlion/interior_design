import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { Case, FamilyOpinion, Selection, SelectionTakeBack } from '../../api/types.ts'
import { familyComments } from '../../lib/family.ts'
import { todayInTaipei, optionLetter } from '../../lib/format.ts'
import { isOpenPlace, placeStateText, type MaterialPlace } from '../../lib/materialWall.ts'
import { materialOrderDatesLine } from '../../lib/materialOrders.ts'
import { overLimit } from '../../lib/clientLimit.ts'
import { quotePath } from '../../lib/quoteLinks.ts'
import { quoteTrialPath } from '../../lib/quoteTrialPath.ts'
import { placeInQuote } from '../../lib/selectionQuote.ts'
import { signedMoney } from '../../lib/selectionPrice.ts'
import { answerText, changeOrderText } from '../../lib/selectionHistory.ts'
import { emptySelection, openPriceNote, selectionAnchor } from '../../lib/selections.ts'
import { measuredQuantity } from '../../lib/selectionSwap.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'
import SelectionDecideBy from '../case/SelectionDecideBy.tsx'
import TakenBackAnswers from '../case/TakenBackAnswers.tsx'
import FamilyWords from '../FamilyWords.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import OpenedForm from '../OpenedForm.tsx'
import MaterialOrderAlert from '../MaterialOrderAlert.tsx'
import OrderSelectionNote from '../OrderSelectionNote.tsx'
import PlanSpotLink from '../plan/PlanSpotLink.tsx'
import PhotoViewer from '../present/PhotoViewer.tsx'
import EarlierOption from './EarlierOption.tsx'
import SelectionForm from './SelectionForm.tsx'
import SelectionOption, { type OptionActions } from './SelectionOption.tsx'
import OverLimitNote from '../OverLimitNote.tsx'
import SendSelection from './SendSelection.tsx'
import SwapWarnings from './SwapWarnings.tsx'
import SelectionTradeEditor from './SelectionTradeEditor.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { selectionsApi } from '../../api/selections.ts'
import { photoUrl } from '../../api/fileUrls.ts'
import { furnishingsPath, materialOrdersAnchor } from '../../lib/casePlaces.ts'

const SelectionToQuote = lazy(() => import('./SelectionToQuote.tsx'))

type Props = OptionActions & {
  place: MaterialPlace
  caseData: Case
  linkedId: number
  addAsked: number
  missingTrade: Map<number, string>
  takeBacks: SelectionTakeBack[]
  family: FamilyOpinion[]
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

async function loadSwap(original: Selection) {
  const [swap, measured] = await Promise.all([
    selectionsApi.selectionSwap(original.id),
    original.quantityMilli ? undefined : casePageApi.getSurfaces(original.caseId).then(
      (schedule) => measuredQuantity(schedule, original.id),
      () => undefined,
    ),
  ])
  return { crews: swap.crews, quantity: measured?.quantityMilli ? measured : { quantityMilli: swap.quantityMilli, unit: swap.unit } }
}

const unknownQuantity = { quantityMilli: 0, unit: '' }

function SelectionDetail({ caseData, place, linkedId, addAsked, missingTrade, takeBacks, family, crewSupplied, saved, onAdded, onJump, ...actions }: Props) {
  const { run, scheduled, suggest, tradeNeeds, taxRate, signed, onChoose, onDeleted } = actions
  const { current, changes, earlier, title, state, orders } = place
  const [adding, setAdding] = useAdding(addAsked)
  const [editingTrade, setEditingTrade] = useState(false)
  const [below, setBelow] = useState<HTMLElement | null>(null)
  const viewing = usePhotoViewing()
  const [first] = current
  const { id, caseId, location, item, trade } = first
  const today = todayInTaipei()
  const choosing = state === 'choosing'
  const changing = state === 'changing'
  const open = isOpenPlace(place)
  const confirmed = first.status === 'confirmed'
  const offered = changing ? changes : current
  const several = offered.length > 1
  const letterOf = (index: number) => (several && index >= 0 ? `選項 ${optionLetter(index)}` : '')
  const photos = [...current, ...changes, ...earlier].flatMap((option) => option.photoIds.map((photoId) => viewerPhoto(photoId, option.spec, title, letterOf(offered.indexOf(option)), option.spec)))
  const viewed = photos.findIndex((photo) => photo.item.id === viewing.viewed)
  const compared = { price: several && offered.some(({ priceDelta }) => typeof priceDelta === 'number'), lead: several && offered.some(({ leadDays }) => leadDays !== undefined) }
  const untraded = current.find((option) => missingTrade.has(option.id))
  const suggested = untraded && missingTrade.get(untraded.id)
  const suppliedId = crewSupplied.find((supplied) => current.some((option) => option.id === supplied))
  const comments = [...new Set(current.map(({ clientComment }) => clientComment).filter(Boolean))]
  const swappable = confirmed && (changing || adding)
  const swapInfo = useLoaded(swappable ? `swap:${id}` : null, () => loadSwap(first))
  const swap = swappable ? { original: first, ...(swapInfo.value?.quantity ?? unknownQuantity) } : undefined
  const warnings = swappable && (
    <>
      {swapInfo.phase === 'failed' && <LoadRetryNotice text="沒載入師傅看過了沒，換款前記得先問。" onRetry={swapInfo.reload} />}
      <SwapWarnings caseName={caseData.name} original={first} orders={orders} crews={swapInfo.value?.crews ?? []} />
    </>
  )
  const waiting = offered[0]
  const { unsignedQuote } = caseData
  const inQuote = placeInQuote(place)
  const pick = unsignedQuote && 'pick' in inQuote ? inQuote : undefined
  const over = inQuote.state === 'placed' && !inQuote.quoted.signed ? overLimit(caseData.clientLimit, unsignedQuote?.total ?? 0) : 0
  const priceNote = confirmed && !first.changeOrderId && !first.quoted && !pick ? openPriceNote(first, signed) : ''

  useEffect(() => {
    document.getElementById(selectionAnchor(linkedId))?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
  }, [linkedId])

  return (
    <>
      <ul className={`options options--${Math.min(current.length, 3)}`} aria-label={`${title}的選項`}>
        {current.map((selection, index) => (
          <SelectionOption key={selection.id} {...actions} selection={selection} label={changing ? '原本' : letterOf(index)} compared={changing ? { price: false, lead: false } : compared} family={family} saved={saved?.id === selection.id ? saved.text : ''} below={below} onView={viewing.open} />
        ))}
      </ul>
      <div ref={setBelow} className="options-below" />
      <div className="stack">
        <p className={`place-state${open ? ' place-state--open' : ''}`}>{first.inPersonAt ? `${placeStateText(place)}・當面選定` : placeStateText(place)}</p>
        {changing && <p>業主確認前，照原本的這一款。</p>}
        {changing && warnings}
        {changing && (
          <section className="stack" aria-label="想換成">
            <h3 className="swap-heading">想換成</h3>
            <ul className={`options options--${Math.min(changes.length, 3)}`} aria-label={`${title}想換的選項`}>
              {changes.map((selection, index) => (
                <SelectionOption key={selection.id} {...actions} selection={selection} label={letterOf(index)} compared={compared} family={family} saved={saved?.id === selection.id ? saved.text : ''} below={below} swap={swap} onView={viewing.open} />
              ))}
            </ul>
          </section>
        )}
        <FamilyWords comments={familyComments(family, offered.map((option) => option.id))} />
        {comments.map((comment) => (
          <p key={comment} className="selection-comment pre-wrap">
            業主說：{comment}
          </p>
        ))}
        {(choosing || changing) && waiting.decision && <SelectionDecideBy title={title} decision={waiting.decision} onSave={(day, leadDays) => run(() => selectionsApi.setSelectionDecideBy(waiting.id, day, leadDays))} />}
        {(choosing || changing) && <SendSelection key={waiting.id} caseData={caseData} title={title} options={offered} run={run} />}
        {pick && unsignedQuote && (
          <Suspense fallback={<p className="muted">載入中…</p>}>
            <SelectionToQuote key={`${pick.pick.selection.id}:${pick.state}`} quoteId={unsignedQuote.id} limit={caseData.clientLimit} inQuote={pick} run={run} onPlaced={() => actions.onSaved(id, pick.pick.target === 0 ? '報價已更新' : '已進報價')} />
          </Suspense>
        )}
        {(open || confirmed) && !adding && (
          <button type="button" className={`button button--block ${state === 'redo' ? 'button--primary' : 'button--secondary'}`} onClick={() => setAdding(true)}>
            {state === 'redo' ? '補新選項' : open ? '加一個選項' : '業主想換'}
          </button>
        )}
        {adding && swap && swapInfo.phase === 'loading' && <p className="muted">載入中…</p>}
        {adding && !(swap && swapInfo.phase === 'loading') && (
          <OpenedForm label={swap ? '業主想換成' : '新增選項'}>
            {!changing && warnings}
            <SelectionForm
              caseId={caseId}
              initial={{ ...emptySelection, location, item, trade }}
              clientBuys={() => Boolean(first.clientBuys)}
              swap={swap}
              taxRate={taxRate}
              signed={signed}
              submitLabel="加入選項"
              setsDeadline
              scheduled={scheduled}
              suggest={suggest}
              tradeNeeds={tradeNeeds}
              onCancel={() => setAdding(false)}
              onSubmit={(filled) => run(async () => onAdded((await selectionsApi.createSelection(caseId, filled)).id))}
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
          {'quoted' in inQuote && (
            <Fact label="報價">
              <span>
                {inQuote.state === 'placed' ? `已進報價（${signedMoney(inQuote.quoted.delta)}）` : '報價裡還是之前那款'}
                {inQuote.state === 'unpriced' && '，現在這款沒寫價差，請直接到報價改'}
              </span>
              <Link className="button button--quiet button--small" to={quotePath(inQuote.quoted.quoteId, caseId)}>看第 {inQuote.quoted.version} 版報價</Link>
            </Fact>
          )}
          {over > 0 && unsignedQuote && (
            <Fact label="上限">
              <OverLimitNote over={over} to={quoteTrialPath(unsignedQuote.id, caseId)} />
            </Fact>
          )}
          {priceNote && (
            <Fact label="價差">
              {priceNote}
              {first.priceSettled && (
                <button type="button" className="button button--quiet button--small" aria-label={`${signed ? '改成要開變更單' : '改成要算進報價'}：${title}`} onClick={() => void run(() => selectionsApi.settleSelectionPrices(caseId, [id], false))}>
                  {signed ? '改成要開' : '改成要算'}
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
                <button type="button" className="button button--secondary button--small" onClick={() => void run(() => selectionsApi.setSelectionTrade(untraded.id, { trade: suggested ?? '' }))}>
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
          {first.clientBuys && (
            <Fact label="誰買">
              業主自己買
              <Link className="button button--quiet button--small" to={furnishingsPath(caseId, 'selections')}>
                看軟裝採購
              </Link>
            </Fact>
          )}
          {suppliedId !== undefined && (
            <Fact label="叫料">
              師傅自備
              <button type="button" className="button button--quiet button--small" aria-label={`改成要訂：${title}`} onClick={() => void run(() => selectionsApi.setSelectionsCrewSupplied(caseId, [suppliedId], false))}>
                改成要訂
              </button>
            </Fact>
          )}
          {orders.map((order) => (
            <Fact key={order.id} label="下訂">
              <span className="place-fact__order">
                {[order.vendor, materialOrderDatesLine(order)].filter(Boolean).join('・')}
                <MaterialOrderAlert order={order} today={today} />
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
                <EarlierOption key={selection.id} selection={selection} family={family} run={run} onDeleted={onDeleted} onView={viewing.open} />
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
