import type { Selection } from '../../api/types.ts'
import { rejectedPlaces, selectionTitle } from '../../lib/selections.ts'

type Props = { selections: Selection[]; onAddOption: (selection: Selection) => void }

function SelectionsToRedo({ selections, onAddOption }: Props) {
  const places = rejectedPlaces(selections)
  if (places.length === 0) {
    return null
  }
  return (
    <section className="notice notice--warning stack" aria-label="業主都不喜歡的選材">
      <strong>業主都不喜歡 {places.length} 項，等你補新選項</strong>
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
              {selection.clientComment && <p className="pre-wrap">業主留言：{selection.clientComment}</p>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default SelectionsToRedo
