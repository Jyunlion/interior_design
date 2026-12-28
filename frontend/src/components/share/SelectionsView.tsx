import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { FamilyOpinion, Selection, ShareView } from '../../api/types.ts'
import { selectionDifferences, selectionOpinion, toggledOpinion, withComment } from '../../lib/family.ts'
import { formatDateTime, formatShortDateTime, optionLetter } from '../../lib/format.ts'
import { hasPrice, ownPurchaseText, pickedTotalText, priceDeltaText, swapDelta, swapPriceText, type Priced } from '../../lib/selectionPrice.ts'
import { answeredItems, selectionAnswers, submitLabel, unanswered, type ItemAnswer } from '../../lib/selectionAnswers.ts'
import { reviewReply, type ItemChange, type ReplyReview } from '../../lib/selectionChanges.ts'
import { canTakeBack, draftGroups, keptPlaces, lastRejection, newestConfirmedFirst, rejectedPlaces, replacedBy, replacedIds, selectionAnchor, takeBackBlockedText, takeBackSummary, type SelectionGroup, type TakeBackSummary } from '../../lib/selections.ts'
import { onlyPicked, pickedPlaces } from '../../lib/selectionPicks.ts'
import { firstToDecide, selectionTitle } from '../../lib/selectionDecisions.ts'
import { revealHeading, revealWhenSettled, scrollBehavior } from '../../lib/reveal.ts'
import { useFamily, type Family } from '../../lib/useFamily.ts'
import '../../styles/selections.css'
import ConfirmForm from './ConfirmForm.tsx'
import DecideBy from './DecideBy.tsx'
import FamilyDifferences from './FamilyDifferences.tsx'
import FamilyLike from './FamilyLike.tsx'
import FamilyPanel from './FamilyPanel.tsx'
import FamilyTalk, { FamilyProblemText } from './FamilyTalk.tsx'
import NextStep from './NextStep.tsx'
import PlainTerms from './PlainTerms.tsx'
import ShareFold from './ShareFold.tsx'
import TakeBackAnswer from './TakeBackAnswer.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { thumbUrl } from '../../api/fileUrls.ts'
import { ApiError } from '../../api/request.ts'

const maxComment = 500
const shownConfirmed = 3

function SelectionDetails({ token, selection, original, priceMissing = false }: { token: string; selection: Selection; original?: Selection; priceMissing?: boolean }) {
  const title = selectionTitle(selection)
  const price = ownPurchaseText(selection, '您') || (original ? swapPriceText(original, selection) : priceDeltaText(selection.priceDelta))
  return (
    <>
      <p className="selection-spec">
        {original && '改成：'}
        {selection.spec}
      </p>
      {price && <p className="selection-price">{price}</p>}
      {priceMissing && !price && <p className="muted">設計師還沒寫價差</p>}
      {selection.note && <p className="muted pre-wrap">{selection.note}</p>}
      {selection.photoIds.length > 0 && (
        <div className="photo-grid">
          {selection.photoIds.map((id) => (
            <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(sharePhotoUrl(token, id))} alt={`${title} 樣品照片`} loading="lazy" />
            </a>
          ))}
        </div>
      )}
    </>
  )
}

function pointedSelection(): number {
  return Number(window.location.hash.replace(`#${selectionAnchor(0).slice(0, -1)}`, '')) || 0
}

type ItemProps = {
  token: string
  pointed: boolean
  group: SelectionGroup
  answer: ItemAnswer
  previous?: Selection
  change?: ItemChange
  priceMissing: boolean
  family: Family
  onOpinion: (group: SelectionGroup, opinions: FamilyOpinion[]) => Promise<boolean>
  onChange: (answer: ItemAnswer) => void
}

function Choice({ name, checked, label, className = '', onPick, foot, children }: { name: string; checked: boolean; label: string; className?: string; onPick: () => void; foot?: ReactNode; children?: ReactNode }) {
  return (
    <div className={`selection-option${checked ? ' selection-option--picked' : ''} ${className}`}>
      <label className="selection-option__pick">
        <span className="checkbox">
          <input type="radio" name={name} checked={checked} onChange={onPick} />
          <strong>{label}</strong>
        </span>
        {children}
      </label>
      {foot}
    </div>
  )
}

function CommentField({ title, keeping, answer, onChange }: { title: string; keeping: boolean; answer: ItemAnswer; onChange: (answer: ItemAnswer) => void }) {
  const [open, setOpen] = useState(false)
  const asksForMore = answer.none && !keeping
  if (!asksForMore && !open && !answer.comment) {
    return (
      <button type="button" className="button button--quiet button--small" aria-label={`留言給設計師：${title}`} onClick={() => setOpen(true)}>
        ＋ 留言給設計師
      </button>
    )
  }
  return (
    <label className="field selection-reply">
      <span>{asksForMore ? '想要什麼感覺？寫一下設計師比較好找（選填）' : '留言給設計師（選填）'}</span>
      <textarea
        className="input"
        rows={2}
        maxLength={maxComment}
        value={answer.comment}
        placeholder={asksForMore ? '例：想要淺一點、不要反光' : answer.none ? '例：想再看深一點的' : '例：縫隙想填深灰色'}
        onChange={(e) => onChange({ ...answer, comment: e.target.value })}
      />
    </label>
  )
}

function OriginalChoice({ token, original }: { token: string; original: Selection }) {
  const [photoId] = original.photoIds
  return (
    <div className="selection-original">
      {photoId !== undefined && (
        <a href={sharePhotoUrl(token, photoId)} target="_blank" rel="noreferrer">
          <img src={thumbUrl(sharePhotoUrl(token, photoId))} alt={`${selectionTitle(original)} 原本的樣品照片`} loading="lazy" />
        </a>
      )}
      <span>
        原本：<strong>{original.spec}</strong>
      </span>
    </div>
  )
}

function WaitingItem({ token, pointed, group, answer, previous, change, priceMissing, family, onOpinion, onChange }: ItemProps) {
  const single = group.options.length === 1
  const { original } = group
  const name = `selection-${group.key}`
  const ids = group.options.map(({ id }) => id)
  const { member, opinions } = family
  const place = useRef<HTMLLIElement>(null)

  useEffect(() => (pointed && place.current ? revealWhenSettled(place.current) : undefined), [pointed])

  return (
    <li ref={place} className={`group__item${pointed ? ' selection-pointed' : ''}`}>
      {pointed && <p className="selection-pointed__note">設計師想請您先看這一項</p>}
      <fieldset className="selection-choice stack">
        <legend className="group__title">
          {group.title} <span className="muted">{original ? '要不要換' : single ? '請確認' : '請選一個'}</span>
        </legend>
        {group.options[0].decision && <DecideBy item={group.options[0].item} decision={group.options[0].decision} ownPurchase={group.options[0].clientBuys} />}
        {change && (
          <div className="notice notice--warning selection-sent">
            <strong>設計師剛改過這一項</strong>
            <ul>
              {change.lines.map((line, index) => (
                <li key={`${index}-${line}`}>{line}</li>
              ))}
            </ul>
            {change.answered && <p>您剛才選的是「{change.answered.choice}」，還沒送出，請再選一次。</p>}
          </div>
        )}
        {previous && (
          <p className="hint pre-wrap">
            這是設計師新找的。{previous.clientComment && `您上次說：${previous.clientComment}`}
          </p>
        )}
        {original && <OriginalChoice token={token} original={original} />}
        {group.options.map((option, index) => (
          <Choice
            key={option.id}
            name={name}
            checked={answer.pick === option.id}
            label={single ? (original ? '換成這款' : '就用這個') : `選項 ${optionLetter(index)}`}
            onPick={() => onChange({ ...answer, pick: option.id, none: false })}
            foot={
              <FamilyLike
                family={family}
                subject={{ selectionId: option.id }}
                name={single ? group.title : `${group.title} 選項 ${optionLetter(index)}`}
                onToggle={() => void onOpinion(group, toggledOpinion(opinions, member, { selectionId: option.id }))}
              />
            }
          >
            <SelectionDetails token={token} selection={option} original={original} priceMissing={priceMissing} />
            {option.photoIds.length === 0 && <p className="text-warning selection-no-photo">沒有照片，請先看實品</p>}
          </Choice>
        ))}
        <Choice name={name} checked={answer.none} label={original ? '不換了，維持原本的' : single ? '不喜歡，請設計師再找' : '都不喜歡，請設計師再找'} className="selection-option--none" onPick={() => onChange({ ...answer, pick: undefined, none: true })} />
        <FamilyProblemText family={family} place={group.key} />
        <FamilyTalk family={family} title={group.title} selectionIds={ids} onSay={(comment) => onOpinion(group, withComment(opinions, member, ids, { selectionId: ids[0] }, comment))} />
        {(answer.none || answer.pick !== undefined) && (
          <>
            <CommentField title={group.title} keeping={original !== undefined} answer={answer} onChange={onChange} />
            <button type="button" className="button button--quiet button--small" aria-label={`這項之後再回覆：${group.title}`} onClick={() => onChange(unanswered)}>
              這項之後再回覆
            </button>
          </>
        )}
      </fieldset>
    </li>
  )
}

function PriceTotal({ picks, taxRate, swapping, signed }: { picks: Priced[]; taxRate: number; swapping: boolean; signed: boolean }) {
  const unstated = picks.filter((pick) => !hasPrice(pick)).length
  const anyStated = unstated < picks.length
  return (
    <div className="notice selection-total" role="status">
      {anyStated && <p className="selection-price">{pickedTotalText(picks.filter(hasPrice), taxRate, swapping)}</p>}
      {anyStated && unstated > 0 && <p>另外 {unstated} 項設計師還沒寫價差，沒算在內。</p>}
      <p>現在只是確認款式，不會直接多收錢。有加減金額的，會寫進報價{signed && '或變更單'}，等您簽名才算數。</p>
    </div>
  )
}

function AnsweredDetails({ token, selection, original }: { token: string; selection: Selection; original?: Selection }) {
  return (
    <>
      {original && <p className="muted">原本：{original.spec}</p>}
      <SelectionDetails token={token} selection={selection} original={original} />
    </>
  )
}

function submitHint(rejected: number, answered: number, kept: number): string {
  if (kept > 0 && kept === answered) {
    return '送出後照原本的做，設計師會看到您的回覆。'
  }
  if (answered > 0 && rejected === answered) {
    return '送出後設計師會看到您的回覆，找好新的選項再請您確認。'
  }
  const confirmed = '確認後師傅會照這些品牌、型號、色號施作；之後要更換，設計師會另外新增一筆請您確認，可能需要追加費用。'
  return rejected > 0 ? `${confirmed}不喜歡的項目，設計師會再找新的給您。` : confirmed
}

function quoted(titles: string[]): string {
  return titles.map((title) => `「${title}」`).join('、')
}

function TakeBackNote({ summary: { until, open, blocked }, onTakeBack }: { summary: TakeBackSummary; onTakeBack: () => void }) {
  return (
    <>
      {open.length > 0 && (
        <div className="selection-take-back">
          <span>
            按錯了？{blocked.length > 0 && `其中 ${open.length} 項 `}
            {formatShortDateTime(until)} 前可以收回。
          </span>
          <button type="button" className="button button--secondary button--small" onClick={onTakeBack}>
            看可以收回的項目
          </button>
        </div>
      )}
      {blocked.map(({ reason, titles }) => (
        <p key={reason}>
          {quoted(titles)}：{reason}
        </p>
      ))}
    </>
  )
}

function ConfirmedItems({ items }: { items: Selection[] }) {
  if (items.length === 0) {
    return null
  }
  const list = (
    <ul>
      {items.map((selection) => (
        <li key={selection.id}>
          {selectionTitle(selection)}：{selection.spec}
        </li>
      ))}
    </ul>
  )
  if (items.length > shownConfirmed) {
    return (
      <details>
        <summary>您確認了 {items.length} 項（看是哪幾項）</summary>
        {list}
      </details>
    )
  }
  return (
    <div>
      <p>您確認了 {items.length} 項：</p>
      {list}
    </div>
  )
}

function ReplySent({ reply, waiting, takeBack, onTakeBack }: { reply: ReplyReview; waiting: string[]; takeBack: TakeBackSummary; onTakeBack: () => void }) {
  if (reply.confirmed.length + reply.rejected.length + reply.kept.length === 0) {
    return null
  }
  return (
    <div className="notice notice--done selection-sent" role="status">
      <strong>已送出，設計師會收到通知</strong>
      <ConfirmedItems items={reply.confirmed} />
      {reply.rejected.length > 0 && (
        <p>
          請設計師再找 {reply.rejected.length} 項：{reply.rejected.join('、')}
        </p>
      )}
      {reply.kept.length > 0 && <p>維持原本的：{reply.kept.join('、')}</p>}
      <p>{waiting.length > 0 ? `還有 ${waiting.length} 項等您回覆：${waiting.join('、')}` : '每一項都回覆了，沒有等您確認的選材。'}</p>
      <TakeBackNote summary={takeBack} onTakeBack={onTakeBack} />
    </div>
  )
}

function ReplyRefused({ reply }: { reply: ReplyReview }) {
  const refused = reply.changed.filter(({ answered }) => answered)
  if (refused.length + reply.gone.length === 0) {
    return null
  }
  return (
    <div className="notice notice--warning selection-sent" role="status">
      {refused.length > 0 && (
        <>
          <strong>設計師剛改過 {refused.length} 項，所以還沒送出</strong>
          <p>{refused.map(({ title }) => title).join('、')}。改的地方寫在下面，請看過再選一次。</p>
        </>
      )}
      {reply.gone.length > 0 && <p>沒有送出：{reply.gone.join('、')}。設計師已經拿掉，或已經有人先回覆。</p>}
    </div>
  )
}

function SelectionsView({ token, selections: all, taxRate = 0, signed = false, family: shared, onUpdated }: UpdateProps & { selections: Selection[]; taxRate?: number; signed?: boolean; family?: FamilyOpinion[] }) {
  const [answers, setAnswers] = useState<Record<string, ItemAnswer>>({})
  const [picked, setPicked] = useState(() => pickedPlaces(all, window.location.hash))
  const selections = onlyPicked(all, picked)
  const groups = firstToDecide(draftGroups(selections))
  const items = answeredItems(groups, answers)
  const picks = items.flatMap(({ picked, group: { original } }): Priced[] => (picked && !picked.clientBuys ? [original ? { priceDelta: swapDelta(original, picked) } : picked] : []))
  const swapping = items.some(({ picked, group }) => picked && group.original)
  const kept = items.filter(({ answer, group }) => answer.none && group.original).length
  const rejected = items.filter(({ answer }) => answer.none).length - kept
  const leftForLater = groups.filter((group) => !items.some((item) => item.group === group)).map((group) => group.title)
  const showsPrice = groups.some((group) => group.options.some((option) => !option.clientBuys && hasPrice(option)))
  const confirmed = newestConfirmedFirst(selections)
  const redoing = rejectedPlaces(selections)
  const keeping = keptPlaces(selections)
  const replaced = replacedIds(selections)
  const [sent, setSent] = useState<ReplyReview | null>(null)
  const [moved, setMoved] = useState<ItemChange[]>([])
  const [gone, setGone] = useState('')
  const family = useFamily(token, all, shared, showLatest)
  const [takenBack, setTakenBack] = useState('')
  const top = useRef<HTMLElement>(null)
  const answered = useRef<HTMLDivElement>(null)
  const [pointed] = useState(pointedSelection)
  const answeredIds = sent?.answeredIds ?? []

  useEffect(() => {
    if (sent || takenBack) {
      top.current?.scrollIntoView?.({ behavior: scrollBehavior(), block: 'start' })
    }
  }, [sent, takenBack])

  async function showLatest(failure: unknown, key: string): Promise<boolean> {
    if (!(failure instanceof ApiError) || failure.code !== 'content_changed') {
      return false
    }
    const view = (await shareApi.getShare(token)) as ShareView
    const latest = view.selections ?? []
    const seen = new Set(draftGroups(latest).map(({ options }) => options[0].fingerprint))
    const stale = groups.filter(({ options }) => !seen.has(options[0].fingerprint))
    const { changed } = reviewReply(stale, items.filter(({ group }) => stale.includes(group)), latest)
    const tapped = stale.find((group) => group.key === key)
    setMoved(changed)
    setGone(tapped && !changed.some((change) => change.title === tapped.title) ? tapped.title : '')
    setAnswers((current) => Object.fromEntries(Object.entries(current).filter(([place]) => !stale.some((group) => group.key === place))))
    onUpdated(view)
    return true
  }

  function sayOpinion(group: SelectionGroup, opinions: FamilyOpinion[]): Promise<boolean> {
    return family.say(opinions, group.key, group.key, () => shareApi.saveSelectionOpinion(token, selectionOpinion(opinions, family.member, group)))
  }

  function handleSent(view: ShareView) {
    const review = reviewReply(groups, items, view.selections ?? [])
    setMoved([])
    setGone('')
    setSent(review)
    setTakenBack('')
    setAnswers(Object.fromEntries(review.changed.flatMap(({ key, answered }) => (answered ? [[key, { ...unanswered, comment: answered.comment }]] : []))))
    onUpdated(view)
  }

  function showAnswered() {
    const fold = answered.current?.closest('details')
    if (fold) {
      fold.open = true
    }
    revealHeading(answered.current)
  }

  async function sendAnswers(name: string): Promise<ShareView> {
    try {
      return await shareApi.answerSelections(token, name, selectionAnswers(items))
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409) {
        return (await shareApi.getShare(token)) as ShareView
      }
      throw failure
    }
  }

  function handleTakenBack(selection: Selection, view: ShareView) {
    setTakenBack(selectionTitle(selection))
    setSent(null)
    onUpdated(view)
  }

  return (
    <section ref={top} className="stack">
      {sent && <ReplyRefused reply={sent} />}
      {sent && <ReplySent reply={sent} waiting={groups.map((group) => group.title)} takeBack={takeBackSummary(selections.filter(({ id }) => answeredIds.includes(id)))} onTakeBack={showAnswered} />}
      {takenBack && (
        <p className="notice notice--done" role="status">
          已收回「{takenBack}」的回覆，設計師會看到。請在下面重新選。
        </p>
      )}
      {(answeredIds.length > 0 || (groups.length === 0 && selections.length > 0)) && <NextStep key={answeredIds.join()} />}
      {selections.length === 0 && <p className="muted">目前沒有選材紀錄。</p>}
      {groups.length > 0 && (
        <p className="muted">
          共 {groups.length} 項待您確認，請對照樣品或照片看過品牌、型號、色號。
          {groups.length > 1 && '可以先回覆看好的幾項，其他的之後再回。'}
        </p>
      )}
      {gone && (
        <p className="notice notice--warning" role="alert">
          「{gone}」剛有人回覆了，或設計師拿掉了，意見沒有存。
        </p>
      )}
      {groups.length > 0 && <FamilyPanel token={token} place={picked.size > 0 ? window.location.hash.slice(1) : ''} family={family} what="家裡的選材要決定了" why="點一下就能標喜歡哪個；" howTo="在每個選項按「喜歡」，" />}
      <PlainTerms texts={groups.flatMap((group) => group.options.flatMap(({ item, spec, note }) => [item, spec, note]))} />
      {groups.length > 0 && (
        <ul className="group">
          {groups.map((group) => (
            <WaitingItem
              key={group.key}
              token={token}
              pointed={groups.length > 1 && group.options.some(({ id }) => id === pointed)}
              group={group}
              answer={answers[group.key] ?? unanswered}
              previous={lastRejection(selections, group)}
              change={[...moved, ...(sent?.changed ?? [])].find(({ key }) => key === group.key)}
              family={family}
              onOpinion={sayOpinion}
              priceMissing={group.options.some(hasPrice)}
              onChange={(answer) => setAnswers((current) => ({ ...current, [group.key]: answer }))}
            />
          ))}
        </ul>
      )}
      {showsPrice && <PriceTotal picks={picks} taxRate={taxRate} swapping={swapping} signed={signed} />}
      {groups.length === 0 && confirmed.some((selection) => !selection.clientBuys && selection.priceDelta) && (
        <p className="notice">有加減金額的項目，以您簽過名的報價{signed && '或變更單'}為準。</p>
      )}
      {items.length > 0 && leftForLater.length > 0 && (
        <p className="notice">
          這次會送出 {items.length} 項。還有 {leftForLater.length} 項沒回覆：{leftForLater.join('、')}。沒回覆的會留著，之後再開同一個連結回覆就可以。
        </p>
      )}
      <FamilyDifferences lines={selectionDifferences(items, family.opinions)} />
      {groups.length > 0 && (
        <ConfirmForm
          label={submitLabel(groups.length, items.length, rejected, kept)}
          hint={submitHint(rejected, items.length, kept)}
          blocker={items.length === 0 ? '還沒選任何一項，請至少回覆一項再送出。' : ''}
          onConfirm={sendAnswers}
          onUpdated={handleSent}
        />
      )}
      {redoing.length + confirmed.length > 0 && (
        <ShareFold id="selections-answered-title" title="已回覆的選材" meta={`${redoing.length + confirmed.length} 項`} open={groups.length === 0}>
          <div ref={answered} className="stack selection-answered" tabIndex={-1}>
            {redoing.length > 0 && (
              <ul className="group" aria-label="設計師再找的選材">
                {redoing.map((selection) => (
                  <li key={selection.id} className="group__item">
                    <div className="row">
                      <span className="group__title">{selectionTitle(selection)}</span>
                      <span className="badge badge--warning">設計師再找</span>
                    </div>
                    <p>您不喜歡之前的選項，設計師找好新的會再請您確認。{!canTakeBack(selection) && !takeBackBlockedText(selection) && '改變主意的話，請直接跟設計師說。'}</p>
                    {selection.clientComment && <p className="selection-comment pre-wrap">您的留言：{selection.clientComment}</p>}
                    <TakeBackAnswer token={token} selection={selection} onTakenBack={(view) => handleTakenBack(selection, view)} />
                  </li>
                ))}
              </ul>
            )}
            {keeping.length > 0 && (
              <ul className="group" aria-label="維持原本的選材">
                {keeping.map((selection) => (
                  <li key={selection.id} className="group__item">
                    <div className="row">
                      <span className="group__title">{selectionTitle(selection)}</span>
                      <span className="badge">維持原本的</span>
                    </div>
                    <p>您看過「{selection.spec}」，決定不換。</p>
                    {selection.clientComment && <p className="selection-comment pre-wrap">您的留言：{selection.clientComment}</p>}
                    <TakeBackAnswer token={token} selection={selection} onTakenBack={(view) => handleTakenBack(selection, view)} />
                  </li>
                ))}
              </ul>
            )}
            {confirmed.length > 0 && (
              <ul className="group" aria-label="已確認的選材">
                {confirmed.map((selection) => (
                  <li key={selection.id} className="group__item">
                    <div className="row">
                      <span className="group__title">{selectionTitle(selection)}</span>
                      <span className={`badge${replaced.has(selection.id) ? '' : ' badge--paid'}`}>{replaced.has(selection.id) ? '已換掉' : selection.inPersonAt ? '見面時選的' : '已確認'}</span>
                    </div>
                    <AnsweredDetails token={token} selection={selection} original={replacedBy(selections, selection)} />
                    {selection.clientComment && <p className="selection-comment pre-wrap">您的留言：{selection.clientComment}</p>}
                    {selection.confirmedAt && (
                      <p className="hint">
                        {selection.inPersonAt ? `設計師 ${formatDateTime(selection.inPersonAt)} 記下您見面時選的` : `${selection.confirmedBy} 於 ${formatDateTime(selection.confirmedAt)} 確認`}
                      </p>
                    )}
                    <TakeBackAnswer token={token} selection={selection} onTakenBack={(view) => handleTakenBack(selection, view)} />
                  </li>
                ))}
              </ul>
            )}
            {confirmed.some((selection) => !canTakeBack(selection) && !takeBackBlockedText(selection)) && <p className="muted">沒有「收回」按鈕的項目要更改，請直接跟設計師說。</p>}
          </div>
        </ShareFold>
      )}
      {selections.length < all.length && (
        <button type="button" className="button button--quiet" onClick={() => setPicked(new Set())}>
          看這個案子的全部選材
        </button>
      )}
    </section>
  )
}

export default SelectionsView
