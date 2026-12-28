import { Fragment, useEffect, useRef, useState } from 'react'
import type { CrewContact, CrewPriceAskInput, CrewPriceMaterial } from '../api/types.ts'
import { matchingMaterial, materialChoiceLabel, materialsForTrade } from '../lib/crewPriceMaterials.ts'
import { askableLines, askableTrades, askedLine, chooseElevator, elevatorChoices, maxAskedLines } from '../lib/crewPrices.ts'
import type { DraftItem } from '../lib/items.ts'
import { revealHeading } from '../lib/reveal.ts'
import CrewChoices from './CrewChoices.tsx'
import ErrorText from './ErrorText.tsx'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { errorMessage } from '../api/request.ts'
import { lineTitle, quantityText } from '../lib/workOrderText.ts'

type Props = { drafts: DraftItem[]; contacts: CrewContact[]; location: string; materials?: CrewPriceMaterial[]; onContactAdded: (contact: CrewContact) => void; onAsk: (input: CrewPriceAskInput) => Promise<unknown>; onClose: () => void }

function CrewPriceAsk({ drafts, contacts, location: suggested, materials, onContactAdded, onAsk, onClose }: Props) {
  const trades = askableTrades(drafts)
  const [trade, setTrade] = useState(trades.length === 1 ? trades[0] : '')
  const [left, setLeft] = useState<string[]>([])
  const [picked, setPicked] = useState<Record<string, number>>({})
  const [crews, setCrews] = useState<number[]>([])
  const [location, setLocation] = useState(suggested)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { form } = useKeepTyping<HTMLDivElement>({ value: [location, note, crews, left, picked], what: '要問師傅的價錢' })
  const heading = useRef<HTMLHeadingElement>(null)
  const { ready, withoutQuantity } = askableLines(drafts, trade)
  const offered = materialsForTrade(materials, trade)
  const materialOf = (draft: DraftItem) => picked[draft.key] ?? matchingMaterial(draft, offered)?.selectionId ?? 0
  const chosen = ready.filter((draft) => !left.includes(draft.key))

  useEffect(() => revealHeading(heading.current), [])

  function chooseTrade(next: string) {
    setTrade(next)
    setLeft([])
    setPicked({})
    setCrews([])
  }

  async function ask() {
    setBusy(true)
    try {
      await onAsk({ trade, location, note, lines: chosen.map((draft) => askedLine(draft, materialOf(draft))), crewContactIds: crews })
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <div ref={form} className="stack">
      <h3 ref={heading} tabIndex={-1} className="section-title">
        問哪個工種
      </h3>
      <div className="chip-row">
        {trades.map((option) => (
          <button key={option} type="button" className={`chip-link${option === trade ? ' chip-link--active' : ''}`} aria-pressed={option === trade} onClick={() => chooseTrade(option)}>
            {option}
          </button>
        ))}
      </div>
      {trade && (
        <>
          <fieldset className="crew-price-choices">
            <legend>要報價的項目（{chosen.length}）</legend>
            {ready.map((draft) => {
              const line = askedLine(draft)
              const checked = !left.includes(draft.key)
              return (
                <Fragment key={draft.key}>
                  <label className="checkbox">
                    <input type="checkbox" checked={checked} onChange={() => setLeft(checked ? [...left, draft.key] : left.filter((key) => key !== draft.key))} />
                    <span className="crew-price-choices__line">
                      <span>{lineTitle(line)}</span>
                      <span className="muted">{quantityText(line.quantityMilli, line.unit)}</span>
                    </span>
                  </label>
                  {checked && offered.length > 0 && (
                    <select className="input crew-price-choices__material" aria-label={`${lineTitle(line)}用業主選的材料`} value={materialOf(draft)} onChange={(event) => setPicked({ ...picked, [draft.key]: Number(event.target.value) })}>
                      <option value={0}>不帶業主選的材料</option>
                      {offered.map((material) => (
                        <option key={material.selectionId} value={material.selectionId}>
                          {materialChoiceLabel(material)}
                        </option>
                      ))}
                    </select>
                  )}
                </Fragment>
              )
            })}
            {withoutQuantity > 0 && <p className="hint">另外 {withoutQuantity} 項還沒填數量，填好才能問。</p>}
            {chosen.length > maxAskedLines && <p className="hint">一次最多問 {maxAskedLines} 項，請分兩次問。</p>}
          </fieldset>
          <CrewChoices contacts={contacts} trade={trade} asked={[]} chosen={crews} onChange={setCrews} onAdded={onContactAdded} />
          <label className="field">
            <span>工地位置</span>
            <input className="input" value={location} maxLength={40} placeholder="例：台北市信義區・5樓" onChange={(event) => setLocation(event.target.value)} />
          </label>
          <div className="chip-row">
            {elevatorChoices.map((choice) => (
              <button key={choice} type="button" className={`chip-link${location.includes(choice) ? ' chip-link--active' : ''}`} aria-pressed={location.includes(choice)} onClick={() => setLocation(chooseElevator(location, choice))}>
                {choice}
              </button>
            ))}
          </div>
          <label className="field">
            <span>給師傅的話（選填）</span>
            <textarea className="input" rows={2} value={note} maxLength={300} placeholder="例：1 月中進場，舊管要先拆" onChange={(event) => setNote(event.target.value)} />
          </label>
          <p className="hint">師傅只會看到項目、規格、業主選的材料、空間、數量和上面的位置與留言。你的報價、成本、業主姓名和完整地址都不會給，也不會知道你還問了誰。</p>
        </>
      )}
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onClose}>
          取消
        </button>
        <button type="button" className="button button--primary" disabled={busy || chosen.length === 0 || chosen.length > maxAskedLines || crews.length === 0} onClick={() => void ask()}>
          {crews.length > 0 ? `產生 ${crews.length} 個連結` : '產生連結'}
        </button>
      </div>
    </div>
  )
}

export default CrewPriceAsk
