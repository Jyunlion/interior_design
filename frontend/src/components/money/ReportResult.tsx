import type { ReactNode } from 'react'
import { barPercent } from '../../lib/monthTrend.ts'
import Money from '../Money.tsx'
import '../../styles/money-trend.css'
import '../../styles/report-result.css'

export type ReportFlow = { key: 'received' | 'spent' | 'studio'; label: string; amount: number; notes?: { label: string; amount: number }[] }

export type ReportFigure = { label: string; amount: number; danger?: boolean; note?: ReactNode }

function FlowRow({ flow: { key, label, amount, notes = [] }, peak }: { flow: ReportFlow; peak: number }) {
  return (
    <div className="report-flow">
      <dt className={`money-key money-key--${key}`}>{label}</dt>
      <dd>
        {peak > 0 && (
          <span className="report-flow__track" aria-hidden="true">
            <span className={`report-flow__bar report-flow__bar--${key}`} style={{ width: `${barPercent(amount, peak)}%` }} />
          </span>
        )}
        <Money amount={amount} />
        {notes
          .filter((note) => note.amount > 0)
          .map((note) => (
            <span key={note.label} className="muted report-flow__note">
              {note.label} <Money amount={note.amount} />
            </span>
          ))}
      </dd>
    </div>
  )
}

type Props = { name: string; label: string; amount: number; warning?: string; flows: ReportFlow[]; barred?: boolean; figures?: ReportFigure[]; children?: ReactNode }

function ReportResult({ name, label, amount, warning, flows, barred = true, figures = [], children }: Props) {
  const peak = barred ? Math.max(0, ...flows.map((flow) => flow.amount)) : 0
  return (
    <section className="report-result" aria-label={name}>
      <p className={`report-result__total${amount < 0 ? ' text-danger' : ''}`}>
        {label}
        <Money amount={amount} />
        {warning && <span className="text-warning report-result__warning">{warning}</span>}
      </p>
      {children}
      <dl className={`report-flows${barred ? '' : ' report-flows--beside'}`}>
        {flows.map((flow) => (
          <FlowRow key={flow.key} flow={flow} peak={peak} />
        ))}
      </dl>
      {figures.length > 0 && (
        <dl className="report-figures">
          {figures.map(({ label: figure, amount: value, danger = false, note }) => (
            <div key={figure} className={value === 0 ? 'print-row' : undefined}>
              <dt>{figure}</dt>
              <dd className={danger ? 'text-danger' : undefined}>
                <Money amount={value} />
                {note}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}

export default ReportResult
