import type { CrewExtraAsk } from '../api/types.ts'
import { chosenExtra, payWithExtras, type ExtraChoices } from '../lib/crewExtras.ts'
import { issueLabel } from '../lib/crewIssues.ts'
import { unbrokenMoney } from '../lib/format.ts'
import ErrorText from './ErrorText.tsx'

type Props = { asks: CrewExtraAsk[]; pay: number | null; choices: ExtraChoices; error: string; onChoose: (choices: ExtraChoices) => void }

function leftOutLabel({ state, amount }: CrewExtraAsk): string {
  if (state === 'pending') {
    return '還沒含，等業主同意再加'
  }
  return amount > 0 ? '還沒含，現在加上' : '還沒含'
}

function ExtrasInPay({ asks, pay, choices, error, onChoose }: Props) {
  const total = pay === null ? null : payWithExtras(pay, asks, choices)
  return (
    <>
      {asks.map((ask) => {
        const chosen = chosenExtra(ask, choices)
        const what = `追加${ask.amount > 0 ? ` ${unbrokenMoney(ask.amount)}` : ''}：${issueLabel(ask.description)}`
        const choice = (included: boolean, label: string) => (
          <button type="button" className={`chip-link${chosen === included ? ' chip-link--active' : ''}`} aria-pressed={chosen === included} onClick={() => onChoose({ ...choices, [ask.issueId]: included })}>
            {label}
          </button>
        )
        return (
          <div key={ask.issueId} className="stack" role="group" aria-label={what}>
            <span>{what}</span>
            <div className="chip-row">
              {choice(true, '上面的工錢已含')}
              {choice(false, leftOutLabel(ask))}
            </div>
          </div>
        )
      })}
      {pay !== null && total !== null && total !== pay && (
        <p>
          <strong>工錢共 {unbrokenMoney(total)}</strong>
        </p>
      )}
      <ErrorText message={error} />
    </>
  )
}

export default ExtrasInPay
