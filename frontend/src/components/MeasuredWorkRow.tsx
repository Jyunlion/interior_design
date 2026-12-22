import { basisChoices, basisLabels, type ConflictChoice, type LineMode, type MeasuredWork, type WorkPlan, type WorkSetting } from '../lib/measuredLines.ts'
import { formatTenths, sumFormula, withoutHeightText, type MeasuredSum } from '../lib/measurements.ts'

type Props = {
  work: MeasuredWork
  price: string
  mode: LineMode
  setting: WorkSetting | null
  plan: WorkPlan | null
  onChange: (setting: WorkSetting | null) => void
}

function formulaFor(sum: MeasuredSum, unit: string, mode: LineMode): string {
  if (sum.parts.length === 0) {
    return ''
  }
  return mode === 'total' ? sumFormula(sum, unit) : sum.parts.map((part) => `${part.name}：${formatTenths(part.tenths)} ${unit}`).join('、')
}

function choiceLabel(choice: ConflictChoice, plan: WorkPlan, mode: LineMode): string {
  if (choice === 'update') {
    return mode === 'total' ? `改成 ${plan.lines[0].quantity} ${plan.work.unit}` : '更新數量'
  }
  return choice === 'add' ? '另外加' : '不加'
}

function MeasuredWorkRow({ work, price, mode, setting, plan, onChange }: Props) {
  const bases = basisChoices(work)
  const formula = plan?.sum ? formulaFor(plan.sum, work.unit, mode) : ''
  const missing = plan?.sum ? withoutHeightText(plan.sum) : ''
  return (
    <li className="measured-work">
      <label className="checkbox measured-work__pick">
        <input type="checkbox" checked={setting !== null} onChange={(event) => onChange(event.target.checked ? { basis: work.basis } : null)} />
        <span className="group__main">
          <span className="group__title">{work.name}</span>
          <span className="muted">{[work.trade, work.catalogItem?.brandModel, price || '未定價'].filter(Boolean).join('・')}</span>
        </span>
      </label>
      {setting && plan && (
        <div className="measured-work__detail">
          {bases.length > 1 && (
            <div className="unit-picks" role="group" aria-label={`${work.name}用哪個面積算`}>
              {bases.map((basis) => (
                <button
                  key={basis}
                  type="button"
                  className={`chip-link${setting.basis === basis ? ' chip-link--active' : ''}`}
                  aria-pressed={setting.basis === basis}
                  onClick={() => onChange({ ...setting, basis })}
                >
                  {basisLabels[basis]}
                </button>
              ))}
            </div>
          )}
          {!setting.basis && <p className="hint">選一種面積來算</p>}
          {formula && (
            <p className="measured-work__formula" aria-live="polite">
              {formula}
            </p>
          )}
          {missing && <p className="hint text-warning">{missing}</p>}
          {plan.existing.length > 0 && plan.lines.length > 0 && (
            <div className="measured-work__conflict">
              <p className="hint">報價已有：{plan.existingText}</p>
              <div className="unit-picks" role="group" aria-label={`報價已有${work.name}`}>
                {plan.choices.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    className={`chip-link${plan.choice === choice ? ' chip-link--active' : ''}`}
                    aria-pressed={plan.choice === choice}
                    onClick={() => onChange({ ...setting, choice })}
                  >
                    {choiceLabel(choice, plan, mode)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </li>
  )
}

export default MeasuredWorkRow
