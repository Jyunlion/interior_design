import { useState } from 'react'
import { api, sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { Selection } from '../../api/types.ts'
import { formatDateTime } from '../../lib/format.ts'
import { draftGroups, optionLetter, selectionTitle } from '../../lib/selections.ts'
import ConfirmForm from './ConfirmForm.tsx'
import type { UpdateProps } from './updateProps.ts'

function SelectionDetails({ token, selection }: { token: string; selection: Selection }) {
  const title = selectionTitle(selection)
  return (
    <>
      <p>{selection.spec}</p>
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

function SelectionsView({ token, selections, onUpdated }: UpdateProps & { selections: Selection[] }) {
  const [picks, setPicks] = useState<Record<string, number>>({})
  const groups = draftGroups(selections)
  const choiceGroups = groups.filter((group) => group.options.length > 1)
  const confirmed = selections.filter((s) => s.status === 'confirmed')
  const unpicked = choiceGroups.filter((group) => !picks[group.key]).length

  return (
    <section className="stack">
      {selections.length === 0 && <p className="muted">目前沒有選材紀錄。</p>}
      {groups.length > 0 && <p className="muted">共 {groups.length} 項待您確認，請對照樣品或照片看過品牌、型號、色號。</p>}
      {groups.length > 0 && (
        <ul className="group">
          {groups.map((group) =>
            group.options.length === 1 ? (
              <li key={group.key} className="group__item">
                <div className="row">
                  <span className="group__title">{group.title}</span>
                  <span className="badge badge--warning">待確認</span>
                </div>
                <SelectionDetails token={token} selection={group.options[0]} />
              </li>
            ) : (
              <li key={group.key} className="group__item">
                <fieldset className="selection-choice stack">
                  <legend className="group__title">
                    {group.title} <span className="muted">請選一個</span>
                  </legend>
                  {group.options.map((option, index) => (
                    <label key={option.id} className={`selection-option${picks[group.key] === option.id ? ' selection-option--picked' : ''}`}>
                      <span className="checkbox">
                        <input
                          type="radio"
                          name={`selection-${group.key}`}
                          checked={picks[group.key] === option.id}
                          onChange={() => setPicks({ ...picks, [group.key]: option.id })}
                        />
                        <strong>選項 {optionLetter(index)}</strong>
                      </span>
                      <SelectionDetails token={token} selection={option} />
                    </label>
                  ))}
                </fieldset>
              </li>
            ),
          )}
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
              {selection.confirmedAt && (
                <p className="hint">
                  {selection.confirmedBy} 於 {formatDateTime(selection.confirmedAt)} 確認
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {groups.length > 0 && (
        <ConfirmForm
          label={`確認這 ${groups.length} 項選材`}
          hint="確認後師傅會照這些品牌、型號、色號施作；之後要更換，設計師會另外新增一筆請您確認，可能需要追加費用。"
          blocker={unpicked > 0 ? `還有 ${unpicked} 項要從選項中選一個。` : ''}
          onConfirm={(name) => api.confirmShare(token, name, choiceGroups.length > 0 ? { choices: Object.values(picks) } : {})}
          onUpdated={onUpdated}
        />
      )}
    </section>
  )
}

export default SelectionsView
