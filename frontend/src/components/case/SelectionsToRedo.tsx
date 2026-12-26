import type { Selection } from '../../api/types.ts'
import { rejectedPlaces } from '../../lib/selections.ts'
import { selectionTitle } from '../../lib/selectionDecisions.ts'

type Props = { selections: Selection[]; onAddOption: (selection: Selection) => void }

function SelectionsToRedo({ selections, onAddOption }: Props) {
  const places = rejectedPlaces(selections)
  if (places.length === 0) {
    return null
  }
  return (
    <section className="stack" aria-label="業主都不喜歡的選材">
      <strong>{places.length} 項業主都不喜歡</strong>
      <ul className="selection-list">
        {places.map((selection) => {
          const title = selectionTitle(selection)
          return (
            <li key={selection.id}>
              <div className="row">
                <span className="group__title">{title}</span>
                <button type="button" className="button button--secondary button--small" aria-label={`補新選項：${title}`} onClick={() => onAddOption(selection)}>
                  補新選項
                </button>
              </div>
              {selection.clientComment && <p className="pre-wrap">業主說：{selection.clientComment}</p>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default SelectionsToRedo
