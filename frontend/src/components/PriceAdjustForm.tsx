import { formatMoney } from '../lib/format.ts'
import MoneyReading from './MoneyReading.tsx'
import { MAX_PERCENT, MIN_PERCENT, tradeLabel, typedAdjustment, type PriceAdjustDirection, type PriceAdjustMode, type PriceAdjustSettings, type PriceChange } from '../lib/priceAdjust.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'

const PREVIEW_LIMIT = 30

const modes: { value: PriceAdjustMode; label: string }[] = [
  { value: 'percent', label: '百分比' },
  { value: 'amount', label: '固定金額' },
]

const directions: { value: PriceAdjustDirection; label: string }[] = [
  { value: 'up', label: '調高' },
  { value: 'down', label: '調低' },
]

type FormProps = {
  trades: string[]
  settings: PriceAdjustSettings
  problem: string
  costOnly?: boolean
  onChange: (settings: PriceAdjustSettings) => void
}

export function PriceAdjustForm({ trades, settings, problem, costOnly = false, onChange }: FormProps) {
  const all = settings.trades.length === 0
  const { form } = useKeepTyping<HTMLDivElement>({ value: settings.value.trim(), what: '還沒套用的調價' })

  function toggleTrade(trade: string) {
    const chosen = settings.trades.includes(trade) ? settings.trades.filter((t) => t !== trade) : [...settings.trades, trade]
    onChange({ ...settings, trades: chosen.length === trades.length ? [] : chosen })
  }

  return (
    <div ref={form} className="stack">
      <div className="chip-row" role="group" aria-label="調價工種">
        <button type="button" className={`chip-link${all ? ' chip-link--active' : ''}`} aria-pressed={all} onClick={() => onChange({ ...settings, trades: [] })}>
          全部
        </button>
        {trades.map((trade) => {
          const active = settings.trades.includes(trade)
          return (
            <button key={trade} type="button" className={`chip-link${active ? ' chip-link--active' : ''}`} aria-pressed={active} onClick={() => toggleTrade(trade)}>
              {tradeLabel(trade)}
            </button>
          )
        })}
      </div>
      <div className="segmented" role="group" aria-label="調價方式">
        {modes.map((option) => (
          <button
            key={option.value}
            type="button"
            className={option.value === settings.mode ? 'segmented__option segmented__option--active' : 'segmented__option'}
            aria-pressed={option.value === settings.mode}
            onClick={() => onChange({ ...settings, mode: option.value })}
          >
            {option.label}
          </button>
        ))}
      </div>
      <div className="segmented" role="group" aria-label="調高或調低">
        {directions.map((option) => (
          <button
            key={option.value}
            type="button"
            className={option.value === settings.direction ? 'segmented__option segmented__option--active' : 'segmented__option'}
            aria-pressed={option.value === settings.direction}
            onClick={() => onChange({ ...settings, direction: option.value })}
          >
            {option.label}
          </button>
        ))}
      </div>
      <label className="field">
        <span>{settings.mode === 'percent' ? '調整幅度（%）' : '每項加減（元）'}</span>
        <input
          className="input"
          inputMode="numeric"
          placeholder={settings.mode === 'percent' ? '例：5' : '例：200'}
          value={settings.value}
          aria-invalid={problem !== ''}
          onChange={(event) => onChange({ ...settings, ...typedAdjustment(event.target.value) })}
        />
        <span className={problem ? 'error-text' : 'hint'}>
          {problem ||
            (settings.mode === 'percent'
              ? `最多調高 ${MAX_PERCENT}%、調低 ${-MIN_PERCENT}%；調整後滿 1,000 元四捨五入到十元，未滿到元。`
              : '整數金額，直接加減，不再進位；低於 0 的會變成 0。')}
        </span>
      </label>
      {settings.mode === 'amount' && <MoneyReading text={settings.value.trim()} explained />}
      <label className="checkbox">
        <input type="checkbox" checked={settings.includeCost} onChange={(event) => onChange({ ...settings, includeCost: event.target.checked })} />
        <span>成本單價也一起調</span>
      </label>
      {costOnly && settings.includeCost && (
        <label className="checkbox">
          <input type="checkbox" checked={settings.keepPrice === true} onChange={(event) => onChange({ ...settings, keepPrice: event.target.checked })} />
          <span>單價先不動，只調成本</span>
        </label>
      )}
    </div>
  )
}

function priceStep(oldValue: number, newValue: number): string {
  return `${formatMoney(oldValue)} → ${formatMoney(newValue)}`
}

export function PriceAdjustPreview({ changes }: { changes: PriceChange[] }) {
  const clamped = changes.filter((change) => change.clamped).length
  return (
    <div className="stack">
      <p className="price-adjust__count" role="status">
        {changes.length > 0 ? `${changes.length} 項會調整` : '沒有要調整的項目（未定價的項目不會調）'}
      </p>
      {clamped > 0 && <p className="notice notice--warning">有 {clamped} 項調降後低於 0 元，會變成 0 元，確認前請再檢查。</p>}
      {changes.length > 0 && (
        <ul className="price-adjust__list" aria-label="調價預覽">
          {changes.slice(0, PREVIEW_LIMIT).map((change) => (
            <li key={change.key} className={change.clamped ? 'price-adjust__row price-adjust__row--clamped' : 'price-adjust__row'}>
              <span>{change.label}</span>
              <span className="muted">
                {change.oldPrice !== change.newPrice && priceStep(change.oldPrice, change.newPrice)}
                {change.oldCost !== change.newCost && `${change.oldPrice !== change.newPrice ? '，' : ''}成本 ${priceStep(change.oldCost, change.newCost)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {changes.length > PREVIEW_LIMIT && <p className="hint">另 {changes.length - PREVIEW_LIMIT} 項</p>}
    </div>
  )
}
