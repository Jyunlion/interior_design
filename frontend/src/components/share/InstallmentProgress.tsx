import type { ShareInstallments } from '../../api/types.ts'
import { clientTapeStages, installmentTotals } from '../../lib/installmentTape.ts'
import InstallmentTape from '../InstallmentTape.tsx'
import Money from '../Money.tsx'

const stageWords = { paid: '已付', partlyPaid: '已付一部分，剩下的這次要付', reported: '已回報匯款', billed: '這次要付', ready: '還沒請款', later: '還沒請款' }

const legend = [
  { key: 'paid', label: '已付' },
  { key: 'reported', label: '已回報，等設計師確認' },
  { key: 'due', label: '', swatch: 'billed' },
  { key: 'later', label: '還沒請款' },
] as const

function InstallmentProgress({ plan, title, toPay }: { plan: ShareInstallments; title: string; toPay: number }) {
  const totals = installmentTotals(plan)
  const dueLabel = totals.due === toPay ? '這次要付' : `這次的${title}`
  return (
    <section className="stack installment-progress" aria-label={title}>
      <InstallmentTape stages={clientTapeStages(plan.lines)} label={`${title}各期`} words={stageWords} />
      <dl className="tape-legend">
        {legend
          .filter(({ key }) => totals[key] > 0)
          .map(({ key, label, ...item }) => (
            <div key={key} className={key === 'due' ? 'tape-legend__now' : undefined}>
              <dt>
                <span className={`stage-swatch stage-swatch--${'swatch' in item ? item.swatch : key}`} aria-hidden="true" />
                {label || dueLabel}
              </dt>
              <dd>
                <Money amount={totals[key]} />
              </dd>
            </div>
          ))}
      </dl>
    </section>
  )
}

export default InstallmentProgress
