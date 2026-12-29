import { useState } from 'react'
import type { CatalogItem } from '../api/types.ts'
import { type CatalogGroup, catalogRowId } from '../lib/catalogList.ts'
import CatalogPrice from './CatalogPrice.tsx'
import MoreRows from './MoreRows.tsx'
import SavedLine from './SavedLine.tsx'

export type CatalogMark = { id: number; place: string; text: string }

type ListProps = {
  place: string
  items: CatalogItem[]
  mark: CatalogMark | null
  withTrade?: boolean
  onEdit: (item: CatalogItem, place: string) => void
}

const firstFound = 30

export function CatalogRows({ place, items, mark, withTrade = false, onEdit }: ListProps) {
  const [all, setAll] = useState(false)
  const shown = all ? items : items.slice(0, firstFound)
  return (
    <ul className="group">
      {shown.map((item) => {
        const saved = mark?.id === item.id && mark.place === place ? mark.text : ''
        return (
          <li key={item.id}>
            <button type="button" id={catalogRowId(place, item.id)} className="list__button catalog-row" onClick={() => onEdit(item, place)}>
              <span className="group__main">
                <span className="catalog-row__name">
                  <span className="visually-hidden">編輯</span> {item.name}
                </span>
                <span className="muted">
                  {[withTrade && item.trade, item.unit, item.brandModel].filter(Boolean).join('・')}
                </span>
              </span>
              <CatalogPrice amount={item.unitPrice} />
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </button>
            <SavedLine text={saved} />
          </li>
        )
      })}
      <MoreRows hidden={items.length - firstFound > 0 ? items.length - firstFound : 0} open={all} unit="項" onToggle={() => setAll(!all)} />
    </ul>
  )
}

type TradesProps = Omit<ListProps, 'place' | 'items' | 'withTrade'> & {
  groups: CatalogGroup[]
  isOpen: (key: string) => boolean
  onToggle: (key: string) => void
}

export function CatalogTrades({ groups, isOpen, onToggle, ...rows }: TradesProps) {
  return (
    <section className="catalog-trades" aria-label="項目分類" hidden={groups.length === 0}>
      {groups.map(({ key, trade, items }) => (
        <div key={key} className="catalog-trade">
          <h2 className="catalog-trade__heading">
            <button type="button" className="catalog-trade__toggle" aria-expanded={isOpen(key)} onClick={() => onToggle(key)}>
              <span>{trade}</span>
              <span className="muted">{items.length} 項</span>
            </button>
          </h2>
          {isOpen(key) && <CatalogRows place={`trade-${key}`} items={items} {...rows} />}
        </div>
      ))}
    </section>
  )
}
