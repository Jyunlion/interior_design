import { useState } from 'react'
import type { Inspiration } from '../api/types.ts'
import { filterChoices, type InspirationFilter } from '../lib/inspirations.ts'
import '../styles/chip-strip.css'
import '../styles/inspirations.css'

type Props = {
  photos: Inspiration[]
  filter: InspirationFilter
  likedStyles?: string[]
  onChange: (filter: InspirationFilter) => void
}

function InspirationFilters({ photos, filter, likedStyles, onChange }: Props) {
  const [searching, setSearching] = useState(false)
  const choices = filterChoices(photos, likedStyles)

  function chip(label: string, active: boolean, change: Partial<InspirationFilter>) {
    return (
      <button key={label} type="button" className={`chip-link${active ? ' chip-link--active' : ''}`} aria-pressed={active} onClick={() => onChange({ ...filter, ...change })}>
        {label}
      </button>
    )
  }

  function toggleSearch() {
    if (searching) {
      onChange({ ...filter, query: '' })
    }
    setSearching(!searching)
  }

  return (
    <div className="inspiration-filters">
      <div className="chip-strip" role="group" aria-label="用空間篩選">
        <button type="button" className={`chip-link${searching ? ' chip-link--active' : ''}`} aria-expanded={searching} onClick={toggleSearch}>
          搜尋
        </button>
        {choices.favourite && chip('最愛', filter.favourite, { favourite: !filter.favourite })}
        {choices.rooms.map(({ key, label }) => chip(label, filter.room === key, { room: filter.room === key ? '' : key, untagged: false }))}
        {choices.untagged && chip('沒標籤', filter.untagged, { untagged: !filter.untagged, room: '', styles: [] })}
      </div>
      {searching && (
        <input
          className="input"
          type="search"
          autoFocus
          aria-label="搜尋靈感圖庫"
          placeholder="搜尋備註、出處、案名"
          value={filter.query}
          onChange={(event) => onChange({ ...filter, query: event.target.value })}
        />
      )}
      {choices.styles.length > 0 && (
        <div className="chip-strip" role="group" aria-label="用風格篩選">
          {choices.styles.map(({ key, label }) => {
            const active = filter.styles.includes(key)
            return chip(label, active, { styles: active ? filter.styles.filter((style) => style !== key) : [...filter.styles, key], untagged: false })
          })}
        </div>
      )}
    </div>
  )
}

export default InspirationFilters
