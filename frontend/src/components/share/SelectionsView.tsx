import { useState, type ReactNode } from 'react'
import { api, sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { Selection } from '../../api/types.ts'
import { formatDateTime } from '../../lib/format.ts'
import { hasPrice, pickedTotalText, priceDeltaText, sumPrices } from '../../lib/selectionPrice.ts'
import { answeredItems, itemAnswer, selectionAnswers, submitLabel, type ItemAnswer } from '../../lib/selectionAnswers.ts'
import { draftGroups, lastRejection, optionLetter, rejectedPlaces, selectionTitle, type SelectionGroup } from '../../lib/selections.ts'
import '../../styles/selections.css'
import ConfirmForm from './ConfirmForm.tsx'
import type { UpdateProps } from './updateProps.ts'

const maxComment = 500

function SelectionDetails({ token, selection, priceMissing = false }: { token: string; selection: Selection; priceMissing?: boolean }) {
  const title = selectionTitle(selection)
  const price = priceDeltaText(selection.priceDelta)
  return (
    <>
      <p className="selection-spec">{selection.spec}</p>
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

type ItemProps = {
  token: string
  group: SelectionGroup
  answer: ItemAnswer
  previous?: Selection
  priceMissing: boolean
  onChange: (answer: ItemAnswer) => void
}

function Choice({ name, checked, label, className = '', onPick, children }: { name: string; checked: boolean; label: string; className?: string; onPick: () => void; children?: ReactNode }) {
  return (
    <label className={`selection-option${checked ? ' selection-option--picked' : ''} ${className}`}>
      <span className="checkbox">
        <input type="radio" name={name} checked={checked} onChange={onPick} />
        <strong>{label}</strong>
      </span>
      {children}
    </label>
  )
}

function CommentField({ title, answer, onChange }: { title: string; answer: ItemAnswer; onChange: (answer: ItemAnswer) => void }) {
  const [open, setOpen] = useState(false)
  if (!answer.none && !open && !answer.comment) {
    return (
      <button type="button" className="button button--quiet button--small" aria-label={`留言給設計師：${title}`} onClick={() => setOpen(true)}>
        ＋ 留言給設計師
      </button>
    )
  }
  return (
    <label className="field selection-reply">
      <span>{answer.none ? '想要什麼感覺？寫一下設計師比較好找（選填）' : '留言給設計師（選填）'}</span>
      <textarea
        className="input"
        rows={2}
        maxLength={maxComment}
        value={answer.comment}
        placeholder={answer.none ? '例：想要淺一點、不要反光' : '例：縫隙想填深灰色'}
        onChange={(e) => onChange({ ...answer, comment: e.target.value })}
      />
    </label>
  )
}

function WaitingItem({ token, group, answer, previous, priceMissing, onChange }: ItemProps) {
  const single = group.options.length === 1
  const name = `selection-${group.key}`
  return (
    <li className="group__item">
      <fieldset className="selection-choice stack">
        <legend className="group__title">
          {group.title} <span className="muted">{single ? '請確認' : '請選一個'}</span>
        </legend>
        {previous && (
          <p className="hint pre-wrap">
            這是設計師新找的。{previous.clientComment && `您上次說：${previous.clientComment}`}
          </p>
        )}
        {group.options.map((option, index) => (
          <Choice key={option.id} name={name} checked={answer.pick === option.id} label={single ? '就用這個' : `選項 ${optionLetter(index)}`} onPick={() => onChange({ ...answer, pick: option.id, none: false })}>
            <SelectionDetails token={token} selection={option} priceMissing={priceMissing} />
          </Choice>
        ))}
        <Choice name={name} checked={answer.none} label={single ? '不喜歡，請設計師再找' : '都不喜歡，請設計師再找'} className="selection-option--none" onPick={() => onChange({ ...answer, pick: undefined, none: true })} />
        {(answer.none || answer.pick !== undefined) && <CommentField title={group.title} answer={answer} onChange={onChange} />}
      </fieldset>
    </li>
  )
}

function PriceTotal({ picks, taxRate }: { picks: Selection[]; taxRate: number }) {
  const unstated = picks.filter((pick) => !hasPrice(pick)).length
  const anyStated = unstated < picks.length
  return (
    <div className="notice selection-total" role="status">
      {anyStated && <p className="selection-price">{pickedTotalText(picks.filter(hasPrice), taxRate)}</p>}
      {anyStated && unstated > 0 && <p>另外 {unstated} 項設計師還沒寫價差，沒算在內。</p>}
      <p>現在只是確認款式，不會直接多收錢。有加減金額的，要等您在變更單上簽名才算數。</p>
    </div>
  )
}

function submitHint(rejected: number, total: number): string {
  if (rejected === total) {
    return '送出後設計師會看到您的回覆，找好新的選項再請您確認。'
  }
  const confirmed = '確認後師傅會照這些品牌、型號、色號施作；之後要更換，設計師會另外新增一筆請您確認，可能需要追加費用。'
  return rejected > 0 ? `${confirmed}不喜歡的項目，設計師會再找新的給您。` : confirmed
}

function SelectionsView({ token, selections, taxRate = 0, onUpdated }: UpdateProps & { selections: Selection[]; taxRate?: number }) {
  const [answers, setAnswers] = useState<Record<string, ItemAnswer>>({})
  const groups = draftGroups(selections)
  const items = answeredItems(groups, answers)
  const picks = items.flatMap(({ picked }) => (picked ? [picked] : []))
  const rejected = items.filter(({ answer }) => answer.none).length
  const unanswered = groups.length - picks.length - rejected
  const showsPrice = groups.some((group) => group.options.some(hasPrice))
  const confirmed = selections.filter((s) => s.status === 'confirmed')
  const redoing = rejectedPlaces(selections)

  return (
    <section className="stack">
      {selections.length === 0 && <p className="muted">目前沒有選材紀錄。</p>}
      {groups.length > 0 && <p className="muted">共 {groups.length} 項待您確認，請對照樣品或照片看過品牌、型號、色號。</p>}
      {groups.length > 0 && (
        <ul className="group">
          {groups.map((group) => (
            <WaitingItem
              key={group.key}
              token={token}
              group={group}
              answer={itemAnswer(group, answers[group.key])}
              previous={lastRejection(selections, group)}
              priceMissing={group.options.some(hasPrice)}
              onChange={(answer) => setAnswers((current) => ({ ...current, [group.key]: answer }))}
            />
          ))}
        </ul>
      )}
      {showsPrice && <PriceTotal picks={picks} taxRate={taxRate} />}
      {redoing.length > 0 && (
        <ul className="group" aria-label="設計師再找的選材">
          {redoing.map((selection) => (
            <li key={selection.id} className="group__item">
              <div className="row">
                <span className="group__title">{selectionTitle(selection)}</span>
                <span className="badge badge--warning">設計師再找</span>
              </div>
              <p>您不喜歡之前的選項，設計師找好新的會再請您確認。</p>
              {selection.clientComment && <p className="selection-comment pre-wrap">您的留言：{selection.clientComment}</p>}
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
                <span className="badge badge--paid">已確認</span>
              </div>
              <SelectionDetails token={token} selection={selection} />
              {selection.clientComment && <p className="selection-comment pre-wrap">您的留言：{selection.clientComment}</p>}
              {selection.confirmedAt && (
                <p className="hint">
                  {selection.confirmedBy} 於 {formatDateTime(selection.confirmedAt)} 確認
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {groups.length === 0 && confirmed.some((selection) => selection.priceDelta) && (
        <p className="notice">有加減金額的項目，以您簽過名的變更單為準。</p>
      )}
      {groups.length > 0 && (
        <ConfirmForm
          label={submitLabel(groups.length, rejected)}
          hint={submitHint(rejected, groups.length)}
          blocker={unanswered > 0 ? `還有 ${unanswered} 項還沒選。` : ''}
          onConfirm={(name) => api.answerSelections(token, name, selectionAnswers(items, sumPrices(picks)))}
          onUpdated={onUpdated}
        />
      )}
    </section>
  )
}

export default SelectionsView
