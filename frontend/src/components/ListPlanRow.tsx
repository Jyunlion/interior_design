import { formatMoney } from '../lib/format.ts'
import { planUnit, withoutCatalog, type QuoteList, type QuotePlan, type QuoteSetting } from '../lib/listQuote.ts'
import Money from './Money.tsx'

type Props = { list: QuoteList; plan: QuotePlan; onChange: (setting: QuoteSetting) => void }

function quotedText({ existing, target }: QuotePlan): string {
  const lines = existing.length > 0 ? existing : target ? [target] : []
  return lines.map((item) => `${item.name} ${item.quantity} ${item.unit}`).join('、')
}

function ListPlanRow({ list, plan, onChange }: Props) {
  const { count, options, option, picked, existing, target, reuse, linked, quantity, price, amount } = plan
  const { kind } = count
  const unit = planUnit(plan)
  const quoted = quotedText(plan)
  const unpriced = !(reuse && target ? target.unitPrice : price).trim()
  const offersCatalog = options.length > 1 || (option !== null && option.name !== kind) || (options.length > 0 && option === null)
  return (
    <li className="measured-work">
      <label className="checkbox measured-work__pick">
        <input type="checkbox" checked={picked} onChange={(event) => onChange({ picked: event.target.checked })} />
        <span className="group__main">
          <span className="group__title">{list.countText(count)}</span>
          <span className="muted">{list.spacesText(count)}</span>
        </span>
      </label>
      {picked && (
        <div className="measured-work__detail">
          {quoted && (
            <div className="measured-work__conflict">
              <p className="hint">報價已有：{quoted}</p>
              {existing.length > 0 && target && (
                <div className="unit-picks" role="group" aria-label={`報價已有${kind}`}>
                  {[true, false].map((choice) => (
                    <button key={String(choice)} type="button" className={`chip-link${reuse === choice ? ' chip-link--active' : ''}`} aria-pressed={reuse === choice} onClick={() => onChange({ reuse: choice })}>
                      {choice ? '更新這一項' : '另外加'}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {!linked && !reuse && offersCatalog && (
            <div className="unit-picks" role="group" aria-label={`${kind}用哪個單價`}>
              {options.map((item) => (
                <button key={item.id} type="button" className={`chip-link${option?.id === item.id ? ' chip-link--active' : ''}`} aria-pressed={option?.id === item.id} onClick={() => onChange({ optionId: item.id, price: undefined })}>
                  {[item.name, item.brandModel, item.unitPrice > 0 ? formatMoney(item.unitPrice) : '未定價'].filter(Boolean).join(' ')}
                </button>
              ))}
              <button type="button" className={`chip-link${option === null ? ' chip-link--active' : ''}`} aria-pressed={option === null} onClick={() => onChange({ optionId: withoutCatalog, price: undefined })}>
                不用項目庫
              </button>
            </div>
          )}
          <div className="list-plan__numbers">
            <label className="field">
              <span>數量（{unit}）</span>
              <input className="input" inputMode="decimal" aria-label={`${kind}數量`} value={quantity} onChange={(event) => onChange({ quantity: event.target.value })} />
            </label>
            {!reuse && (
              <label className="field">
                <span>單價（元）</span>
                <input className="input" inputMode="numeric" aria-label={`${kind}單價`} placeholder="未定價" value={price} onChange={(event) => onChange({ price: event.target.value })} />
              </label>
            )}
            {unpriced ? (
              <p className="hint list-plan__amount">單價可以加入後再填，送出報價前要填好。</p>
            ) : (
              <p className="list-plan__amount">
                小計 <Money amount={amount} />
              </p>
            )}
          </div>
        </div>
      )}
    </li>
  )
}

export default ListPlanRow
