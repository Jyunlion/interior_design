import { useEffect, useRef } from 'react'
import type { CatalogItem } from '../api/types.ts'
import { defaultUnitListLimit, defaultUnitMatches } from '../lib/defaultUnit.ts'
import { formatMoney } from '../lib/format.ts'
import type { DraftItem } from '../lib/items.ts'
import { revealMessage } from '../lib/reveal.ts'

type Props = {
  drafts: DraftItem[]
  catalog: CatalogItem[]
  onApply: (key: string, match: CatalogItem) => void
  onSend: () => void
}

function DefaultUnitNotice({ drafts, catalog, onApply, onSend }: Props) {
  const element = useRef<HTMLDivElement>(null)
  const matches = defaultUnitMatches(drafts, catalog)
  const shown = matches.slice(0, defaultUnitListLimit)
  const hidden = matches.length - shown.length

  useEffect(() => {
    revealMessage(element.current)
  }, [])

  return (
    <div ref={element} className="notice notice--warning stack" role="alert">
      <p>{matches.length > 0 ? `${matches.length} 項還是預設單位「式」，項目庫有對應的單位與單價` : '都已套用項目庫，確認數量後再送出'}</p>
      {shown.length > 0 && (
        <ul className="default-unit-list">
          {shown.map(({ item, match }) => (
            <li key={item.key} className="default-unit-list__row">
              <span className="group__main">
                <span className="group__title">{item.name.trim()}</span>
                <span className="muted">
                  項目庫：{match.name}，{match.unit}
                  {match.unitPrice > 0 ? ` × ${formatMoney(match.unitPrice)}` : ''}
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
      <div className="button-row button-row--split">
        <button type="button" className={matches.length > 0 ? 'button button--quiet' : 'button button--primary'} onClick={onSend}>
          {matches.length > 0 ? '照樣送出' : '送出'}
        </button>
      </div>
    </div>
  )
}

export default DefaultUnitNotice
