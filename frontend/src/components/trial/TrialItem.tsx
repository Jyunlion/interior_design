import { useId } from 'react'
import { formatAmount, formatMoney, parseMoney, unbrokenMoney } from '../../lib/format.ts'
import { signedAmount } from '../../lib/budgetGap.ts'
import { changeOf, lineMargin, marginChange, withTax, type TrialChange, type TrialEdit, type TrialLine } from '../../lib/quoteTrial.ts'
import { adjustPrice } from '../../lib/priceAdjust.ts'
import MoneyField from '../MoneyField.tsx'
import Money from '../Money.tsx'
import TrialCost from './TrialCost.tsx'

type Props = { line: TrialLine; open: boolean; taxRate: number; showMargin: boolean; onToggle: () => void; onEdit: (edit: TrialEdit | null, done: boolean) => void }

const cheaper = [
  { label: '95 折', percent: -5 },
  { label: '9 折', percent: -10 },
  { label: '8 折', percent: -20 },
]

function stateOf({ edit, before, after, cut }: TrialLine): string {
  if (edit?.how === 'drop') {
    return '拿掉'
  }
  if (edit?.how === 'later') {
    return '之後再做'
  }
  if (before === after) {
    return ''
  }
  return edit ? '改過' : `降 ${cut}%`
}

function detailOf({ item, result }: TrialLine): string {
  const { quantity, unit, unitPrice, brandModel, space } = result ?? item
  const price = parseMoney(unitPrice)
  return [space?.trim(), `${quantity.trim() || '未填數量'} ${unit} × ${price === null ? '未填單價' : unbrokenMoney(price)}`, brandModel.trim()].filter(Boolean).join('・')
}

function savedText(amount: number, taxRate: number): string {
  const saved = withTax(amount, taxRate)
  return `${taxRate > 0 ? '含稅 ' : ''}${saved < 0 ? '+' : ''}${formatAmount(-saved)}`
}

function marginText(line: TrialLine): string {
  const [before, after] = [lineMargin(line.item), lineMargin(line.result)]
  if (after === null) {
    return before === null ? '這項沒填成本，先不算毛利' : '成本還不知道，這項先不算毛利'
  }
  if (before === null) {
    return line.result ? `調了之後毛利 ${formatMoney(after)}` : '這項沒填成本，不知道毛利'
  }
  const moved = marginChange(line)
  return `這項毛利 ${formatMoney(before)}${moved ? `，調了之後 ${signedAmount(moved)}` : ''}`
}

function TrialItem({ line, open, taxRate, showMargin, onToggle, onEdit }: Props) {
  const panel = useId()
  const { item, edit, before, after, problem } = line
  const name = item.name.trim() || '未命名項目'
  const state = stateOf(line)
  const gone = edit?.how === 'drop' || edit?.how === 'later'
  const whole = savedText(before, taxRate)
  const change = edit?.how === 'change' ? edit : null
  const saved = savedText(before - after, taxRate)
  const price = parseMoney(item.unitPrice) ?? 0

  function update(patch: Partial<TrialChange>) {
    onEdit({ ...(change ?? changeOf(item)), ...patch }, false)
  }

  return (
    <li className={['trial-item', gone && 'trial-item--gone', edit?.how === 'later' && 'trial-item--later', open && 'trial-item--open'].filter(Boolean).join(' ')}>
      <button type="button" className="trial-item__summary" aria-expanded={open} aria-controls={open ? panel : undefined} onClick={onToggle}>
        <span className="trial-item__name">{name}</span>
        <span className="trial-item__amount">
          {before !== after && !gone && <s>{formatAmount(before)}</s>} {gone ? <s>{formatAmount(before)}</s> : <Money amount={after} />}
        </span>
        <span className="trial-item__detail">{detailOf(line)}</span>
        {state && (
          <span className="trial-item__state">
            {state}
            {before !== after && `・${saved}`}
          </span>
        )}
      </button>
      {open && (
        <div id={panel} className="trial-item__panel">
          <div className="trial-item__choices" role="group" aria-label={`${name}怎麼調`}>
            <button type="button" className="trial-choice" aria-pressed={edit?.how === 'drop'} onClick={() => onEdit(edit?.how === 'drop' ? null : { how: 'drop' }, true)}>
              拿掉<span>{whole}</span>
            </button>
            <button type="button" className="trial-choice" aria-pressed={edit?.how === 'later'} onClick={() => onEdit(edit?.how === 'later' ? null : { how: 'later' }, true)}>
              之後再做<span>{whole}</span>
            </button>
            <button type="button" className="trial-choice" aria-pressed={change !== null} onClick={() => onEdit(change ? null : changeOf(item), false)}>
              改便宜<span>{change && before !== after ? saved : '數量或單價'}</span>
            </button>
          </div>
          {change && (
            <div className="trial-item__change">
              <div className="trial-item__fields">
                <label className="field">
                  <span>數量（{item.unit}）</span>
                  <input className="input" inputMode="decimal" value={change.quantity} aria-invalid={problem?.field === 'quantity' || undefined} onChange={(event) => update({ quantity: event.target.value })} />
                </label>
                <MoneyField label="單價" value={change.unitPrice} aria-invalid={problem?.field === 'unitPrice' || undefined} onChange={(unitPrice) => update({ unitPrice })} />
              </div>
              {problem && <p className="error">{problem.message.replace(/^：/, '')}</p>}
              {price > 0 && (
                <div className="chip-row" role="group" aria-label="單價打折">
                  {cheaper.map(({ label, percent }) => {
                    const lower = String(adjustPrice(price, { mode: 'percent', value: percent }).price)
                    return (
                      <button key={label} type="button" className={change.unitPrice === lower ? 'chip-link chip-link--active' : 'chip-link'} aria-pressed={change.unitPrice === lower} onClick={() => update({ unitPrice: lower })}>
                        {label}
                      </button>
                    )
                  })}
                </div>
              )}
              {showMargin && <TrialCost name={name} item={item} change={change} invalid={problem?.field === 'unitCost'} onChange={update} />}
              <label className="field">
                <span>換成什麼規格（選填）</span>
                <input className="input" value={change.brandModel} onChange={(event) => update({ brandModel: event.target.value })} />
              </label>
            </div>
          )}
          {showMargin && (
            <p className="trial-item__margin">{marginText(line)}</p>
          )}
          {edit && (
            <div className="trial-item__end">
              <button type="button" className="button button--quiet button--small" onClick={() => onEdit(null, true)}>
                照原本
              </button>
              {change && (
                <button type="button" className="button button--secondary button--small" disabled={problem !== null} onClick={onToggle}>
                  好了
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  )
}

export default TrialItem
