import type { CatalogItem } from '../api/types.ts'
import { defaultUnitListLimit, type DefaultUnitMatch } from '../lib/defaultUnit.ts'
import { unbrokenMoney } from '../lib/format.ts'

type Props = { matches: DefaultUnitMatch[]; onApply: (key: string, match: CatalogItem) => void }

function DefaultUnitRows({ matches, onApply }: Props) {
  const shown = matches.slice(0, defaultUnitListLimit)
  const hidden = matches.length - shown.length
  return (
    <>
      {shown.length > 0 && (
        <ul className="default-unit-list">
          {shown.map(({ item, match }) => (
            <li key={item.key} className="default-unit-list__row">
              <span className="group__main">
                <span className="group__title">{item.name.trim()}</span>
                <span className="muted">
                  項目庫：{match.name}，{match.unit}
                  {match.unitPrice > 0 ? ` × ${unbrokenMoney(match.unitPrice)}` : ''}
                </span>
              </span>
              <button type="button" className="button button--secondary" aria-label={`${item.name.trim()} 套用項目庫`} onClick={() => onApply(item.key, match)}>
                套用項目庫
              </button>
            </li>
          ))}
        </ul>
      )}
      {hidden > 0 && <p className="muted">另有 {hidden} 項</p>}
    </>
  )
}

export default DefaultUnitRows
