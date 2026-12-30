import { useState, type ReactNode, type Ref } from 'react'
import type { CatalogItem } from '../api/types.ts'
import { catalogSuggestions } from '../lib/catalogSuggestions.ts'
import type { DraftItem } from '../lib/items.ts'
import { maxItemSpace, unassignedSpace } from '../lib/itemSpaces.ts'
import '../styles/item-facts.css'

export type ItemFactsProps = {
  item: DraftItem
  catalog: CatalogItem[]
  units: string[]
  trades: string[]
  spaces: string[]
  inheritedTrade: boolean
  unitRef: Ref<HTMLElement>
  unitError: { 'aria-invalid'?: boolean; 'aria-describedby'?: string }
  onUpdate: (patch: Partial<DraftItem>) => void
}

type FactName = 'unit' | 'trade' | 'space'

type Fact = {
  name: FactName
  label: string
  value: string
  shown?: string
  suggested?: string
  aside?: string
  choices: string[]
  placeholder: string
  maxLength?: number
}

function FactPicks({ fact, onPick, onType }: { fact: Fact; onPick: (value: string) => void; onType: (value: string) => void }) {
  const [typing, setTyping] = useState(false)
  const listed = fact.choices.includes(fact.value)
  const custom = typing || fact.choices.length === 0 || (fact.value !== '' && !listed)
  return (
    <div className="item-facts__picks" role="group" aria-label={`選${fact.label}`}>
      {fact.choices.map((choice) => {
        const picked = !typing && fact.value === choice
        return (
          <button key={choice} type="button" className={`chip-link${picked ? ' chip-link--active' : ''}`} aria-pressed={picked} onClick={() => onPick(choice)}>
            {choice || unassignedSpace}
          </button>
        )
      })}
      {fact.choices.length > 0 && (
        <button type="button" className="chip-link" aria-pressed={custom} onClick={() => setTyping(true)}>
          其他
        </button>
      )}
      {custom && <input className="input item-facts__input" aria-label={fact.label} autoFocus={typing} placeholder={fact.placeholder} maxLength={fact.maxLength} value={fact.value} onChange={(event) => onType(event.target.value)} />}
    </div>
  )
}

function ItemFacts({ item, catalog, units, trades, spaces, inheritedTrade, unitRef, unitError, onUpdate }: ItemFactsProps) {
  const [open, setOpen] = useState<FactName | null>(null)
  const trade = item.trade.trim()
  const space = item.space?.trim() ?? ''
  const facts: Fact[] = [
    { name: 'unit', label: '單位', value: item.unit.trim(), choices: units, placeholder: '例：樘' },
    {
      name: 'trade',
      label: '工種',
      value: trade,
      suggested: trade ? undefined : catalogSuggestions(catalog, item.name, '').find((match) => match.trade.trim())?.trade.trim(),
      aside: inheritedTrade ? '同上一項' : undefined,
      choices: trades,
      placeholder: '拆除、水電、木作…',
    },
    { name: 'space', label: '空間', value: space, suggested: space ? undefined : spaces.find((name) => item.name.includes(name)), choices: spaces.length > 0 ? ['', ...spaces] : [], placeholder: '例：主臥', maxLength: maxItemSpace },
  ]
  const opened = facts.find(({ name }) => name === open)

  function cell({ name, label, value, suggested, aside }: Fact): ReactNode {
    if (suggested) {
      return (
        <button key={name} type="button" className="item-fact item-fact--suggested" aria-label={`${label}：＋ ${suggested}`} onClick={() => onUpdate({ [name]: suggested })}>
          <span className="item-fact__label">{label}</span>
          <span className="item-fact__value">＋ {suggested}</span>
        </button>
      )
    }
    return (
      <button
        key={name}
        ref={name === 'unit' ? (unitRef as Ref<HTMLButtonElement>) : undefined}
        type="button"
        className={`item-fact${value ? '' : ' item-fact--empty'}`}
        aria-label={`${label}：${aside ? `${aside} ` : ''}${value || '選'}`}
        aria-expanded={open === name}
        {...(name === 'unit' ? unitError : {})}
        onClick={() => setOpen(open === name ? null : name)}
      >
        <span className="item-fact__label">
          {label}
          {aside && <small>・{aside}</small>}
        </span>
        <span className="item-fact__value">{value || '選'}</span>
      </button>
    )
  }

  return (
    <div className="item-facts">
      <div className="item-facts__row">{facts.map(cell)}</div>
      {opened && (
        <FactPicks
          key={opened.name}
          fact={opened}
          onPick={(value) => {
            onUpdate({ [opened.name]: value })
            setOpen(null)
          }}
          onType={(value) => onUpdate({ [opened.name]: value })}
        />
      )}
    </div>
  )
}

export default ItemFacts
