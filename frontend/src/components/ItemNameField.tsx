import { useEffect, useState, type InputHTMLAttributes, type KeyboardEvent, type Ref } from 'react'
import type { CatalogItem } from '../api/types.ts'
import { api } from '../api/client.ts'
import { catalogSuggestions, suggestionQuery } from '../lib/catalogSuggestions.ts'
import CatalogPrice from './CatalogPrice.tsx'

type Props = {
  itemKey: string
  value: string
  trade: string
  catalog: CatalogItem[]
  inputRef: Ref<HTMLInputElement>
  errorProps: InputHTMLAttributes<HTMLInputElement>
  onChange: (name: string) => void
  onPick: (item: CatalogItem) => void
}

function mergeById(first: CatalogItem[], second: CatalogItem[]): CatalogItem[] {
  const seen = new Set(first.map((item) => item.id))
  return [...first, ...second.filter((item) => !seen.has(item.id))]
}

function ItemNameField({ itemKey, value, trade, catalog, inputRef, errorProps, onChange, onPick }: Props) {
  const [focused, setFocused] = useState(false)
  const [dismissed, setDismissed] = useState<string | null>(value)
  const [active, setActive] = useState(-1)
  const [searched, setSearched] = useState<CatalogItem[]>([])
  const listId = `item-name-suggestions-${itemKey}`
  const query = focused && dismissed !== value && suggestionQuery(value) ? value.trim() : ''
  const suggestions = query ? catalogSuggestions(mergeById(searched, catalog), value, trade) : []

  useEffect(() => {
    if (!query) {
      return
    }
    let current = true
    const timer = setTimeout(() => {
      api
        .listCatalog(query)
        .then((found) => {
          if (current && Array.isArray(found)) {
            setSearched(found)
          }
        })
        .catch(() => undefined)
    }, 200)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [query])

  const open = suggestions.length > 0
  const activeIndex = active < suggestions.length ? active : -1

  function change(name: string) {
    setActive(-1)
    setDismissed(null)
    onChange(name)
  }

  function pick(item: CatalogItem) {
    setDismissed(item.name)
    setActive(-1)
    onPick(item)
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!open) {
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const last = suggestions.length - 1
      if (event.key === 'ArrowDown') {
        setActive(activeIndex >= last ? 0 : activeIndex + 1)
      } else {
        setActive(activeIndex <= 0 ? last : activeIndex - 1)
      }
      return
    }
    if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault()
      pick(suggestions[activeIndex])
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      setDismissed(value)
      setActive(-1)
    }
  }

  return (
    <div className="name-suggest">
      <label className="field">
        <span>項目名稱</span>
        <input
          ref={inputRef}
          className="input"
          value={value}
          placeholder="例：客廳造型天花板"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
          autoComplete="off"
          {...errorProps}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={keyDown}
          onChange={(e) => change(e.target.value)}
        />
      </label>
      {open && (
        <ul id={listId} className="name-suggest__list" role="listbox" aria-label="項目庫建議">
          {suggestions.map((item, index) => (
            <li
              key={item.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              className={`name-suggest__option${index === activeIndex ? ' name-suggest__option--active' : ''}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(item)}
            >
              <span className="group__main">
                <span className="group__title">{item.name}</span>
                <span className="muted">{[item.trade, item.unit, item.brandModel].filter(Boolean).join('，')}</span>
              </span>
              <CatalogPrice amount={item.unitPrice} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default ItemNameField
