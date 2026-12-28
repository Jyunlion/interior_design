import type { CabinetHolds, CabinetHoldsInput } from '../../api/types.ts'
import { fitsText, holdsByName, holdsLabel, holdsOptions, problemText } from '../../lib/cabinetHolds.ts'
import { cabinetTitle, sizeText } from '../../lib/cabinets.ts'
import type { CountedCabinet } from '../../lib/storageCheck.ts'

type Props = { counted: CountedCabinet[]; busy: boolean; onHold: (cabinets: CabinetHoldsInput[]) => void }

function CabinetUse({ cabinet, counted: { problem } }: CountedCabinet, busy: boolean, onHold: Props['onHold']) {
  const title = cabinetTitle(cabinet)
  return (
    <li key={cabinet.id} className="group__item storage-use">
      <span className="group__main">
        <span className="group__title">{title}</span>
        <span className="muted">{sizeText(cabinet)}</span>
        {problem ? <span className="text-warning">{problemText(cabinet, problem)}</span> : <span>{fitsText(cabinet) || '沒拿來比'}</span>}
      </span>
      <select className="input" aria-label={`主要放什麼：${title}`} disabled={busy} value={cabinet.holds ?? ''} onChange={(event) => onHold([{ id: cabinet.id, holds: event.target.value as CabinetHolds }])}>
        {!cabinet.holds && <option value="">放什麼？</option>}
        {holdsOptions.map(({ key, label }) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </li>
  )
}

function CabinetUses({ counted, busy, onHold }: Props) {
  const left = counted.filter(({ counted: { problem } }) => problem)
  const done = counted.filter(({ counted: { problem } }) => !problem)
  const guesses = left.flatMap(({ cabinet }) => {
    const holds = cabinet.holds ? undefined : holdsByName(cabinet.name)
    return holds ? [{ id: cabinet.id, name: cabinet.name, holds }] : []
  })
  return (
    <>
      {left.length > 0 && (
        <section className="stack" aria-label="還沒算的櫃子">
          <h2 className="section-title">還沒算的 {left.length} 座</h2>
          {guesses.length > 0 && (
            <div className="notice notice--action">
              <span>{[...new Set(guesses.map(({ name, holds }) => `${name}：${holdsLabel(holds)}`))].join('、')}</span>
              <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => onHold(guesses.map(({ id, holds }) => ({ id, holds })))}>
                照名稱選好 {guesses.length} 座
              </button>
            </div>
          )}
          <ul className="group">{left.map((one) => CabinetUse(one, busy, onHold))}</ul>
        </section>
      )}
      {done.length > 0 && (
        <details className="cabinet-more card">
          <summary>算進來的 {done.length} 座</summary>
          <ul className="group">{done.map((one) => CabinetUse(one, busy, onHold))}</ul>
        </details>
      )}
    </>
  )
}

export default CabinetUses
