import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import type { Case, DesignOverview as Overview, DesignStage, DesignStageStep, Measurement } from '../../api/types.ts'
import type { CaseTabTarget } from '../../lib/caseTabs.ts'
import { designRows, type DesignRow, type DesignRowGroup, type NextStep, type RowMark } from '../../lib/designOverview.ts'
import { designShapes } from '../../lib/designShapes.ts'
import { designStageStepNames, openQuoteId, visibleDesignStage } from '../../lib/designStage.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { loadLocalMeasurements } from '../../lib/localDrafts.ts'
import { matchesSaved } from '../../lib/measurements.ts'
import { quotePath } from '../../lib/quoteLinks.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import '../../styles/design-overview.css'
import { casePageApi } from '../../api/casePage.ts'
import { casesApi } from '../../api/cases.ts'
import { errorMessage } from '../../api/request.ts'

type Props = { caseData: Case; onShowTab: (tab: CaseTabTarget) => void; onChanged: (caseData: Case) => void }

type OpenProps = { opens: DesignRow['opens'] | NextStep['opens']; className: string; onShowTab: Props['onShowTab']; children: ReactNode }

function Open({ opens, className, onShowTab, children }: OpenProps) {
  return 'to' in opens ? (
    <Link className={className} to={opens.to}>
      {children}
    </Link>
  ) : (
    <button type="button" className={className} onClick={() => onShowTab(opens.tab as CaseTabTarget)}>
      {children}
    </button>
  )
}

const badges: Partial<Record<RowMark, string>> = { done: 'm4 8.4 2.8 2.8L12 5.4', waiting: 'M8 4.4V8l2.4 1.6' }

function RowIcon({ row: { key, mark } }: { row: DesignRow }) {
  const badge = badges[mark]
  return (
    <span className="design-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path d={designShapes[key]} />
      </svg>
      {badge && (
        <svg className="design-icon__badge" viewBox="0 0 16 16">
          <path d={badge} />
        </svg>
      )}
    </span>
  )
}

function OverviewRow({ row, onShowTab }: { row: DesignRow; onShowTab: Props['onShowTab'] }) {
  const { opens, title, text, mark, next } = row
  return (
    <li className={next && 'design-next'}>
      <Open opens={opens} className={`design-row design-row--${mark}`} onShowTab={onShowTab}>
        <RowIcon row={row} />
        <span className="design-row__title">{title}</span>
        <span className="design-row__state">{text}</span>
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </Open>
      {next && (
        <Open opens={next.opens} className="button button--primary button--block" onShowTab={onShowTab}>
          {next.text}
        </Open>
      )}
    </li>
  )
}

function LaterRow({ row, onShowTab }: { row: DesignRow; onShowTab: Props['onShowTab'] }) {
  const { opens, title, text, telling } = row
  return (
    <li>
      <Open opens={opens} className="design-later__item" onShowTab={onShowTab}>
        <RowIcon row={row} />
        <span>{title}</span>{' '}
        <span className={telling ? 'design-later__state' : 'visually-hidden'}>{text}</span>
      </Open>
    </li>
  )
}

function RowGroup({ group: { title, rows }, onShowTab }: { group: DesignRowGroup; onShowTab: Props['onShowTab'] }) {
  const isLater = ({ mark, next }: DesignRow) => mark === 'none' && !next
  const later = rows.filter(isLater)
  const now = rows.filter((row) => !isLater(row))
  return (
    <section aria-label={title}>
      <h2 className="design-overview__title">{title}</h2>
      {now.length > 0 && (
        <ul className="group">
          {now.map((row) => (
            <OverviewRow key={row.key} row={row} onShowTab={onShowTab} />
          ))}
        </ul>
      )}
      {later.length > 0 && (
        <ul className="design-later">
          {later.map((row) => (
            <LaterRow key={row.key} row={row} onShowTab={onShowTab} />
          ))}
        </ul>
      )}
    </section>
  )
}

function hasUnsavedMeasurements(caseId: number, saved: Measurement[]): boolean {
  const local = loadLocalMeasurements(caseId)
  return local !== null && !matchesSaved(local.drafts, saved)
}

function QuoteBar({ caseId, stage }: { caseId: number; stage: DesignStage }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const quoteId = openQuoteId(stage)
  const tone = stage.next === 'quote' ? 'button--primary' : 'button--secondary'

  async function create() {
    setBusy(true)
    try {
      const quote = await casePageApi.createQuote(caseId)
      void navigate(quotePath(quote.id, caseId))
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <ActionBar notice={<ErrorText message={error} />}>
      {quoteId ? (
        <Link className={`button ${tone}`} to={quotePath(quoteId, caseId)}>
          看報價單
        </Link>
      ) : (
        <button type="button" className={`button ${tone}`} disabled={busy} onClick={() => void create()}>
          建立報價
        </button>
      )}
    </ActionBar>
  )
}

type StepsProps = { caseId: number; steps: DesignStageStep[]; onChanged: (caseData: Case) => void }

function UnneededSteps({ caseId, steps, onChanged }: StepsProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const skipped = steps.filter(({ state }) => state === 'skipped').length

  async function toggle({ key, state }: DesignStageStep) {
    setBusy(true)
    try {
      onChanged(await casesApi.setDesignStageSkipped(caseId, key, state !== 'skipped'))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <details className="help-fold">
      <summary>這案不用做的步驟{skipped > 0 && ` ${skipped} 項`}</summary>
      <div className="chip-row" role="group" aria-label="這案不用做的步驟">
        {steps.map((step) => {
          const off = step.state === 'skipped'
          return (
            <button key={step.key} type="button" className={`chip-link${off ? ' chip-link--active' : ''}`} aria-pressed={off} disabled={busy} onClick={() => void toggle(step)}>
              {designStageStepNames[step.key]}
              {off && '不需要'}
            </button>
          )
        })}
      </div>
      <ErrorText message={error} />
    </details>
  )
}

function DesignOverview({ caseData, onShowTab, onChanged }: Props) {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [unsaved, setUnsaved] = useState(false)
  const [error, setError] = useState('')
  const stage = visibleDesignStage(caseData)
  const skippable = stage?.steps.filter((step) => step.skippable) ?? []

  useFreshLoad(
    caseData.id,
    async () => {
      const [loaded, saved] = await Promise.all([casePageApi.designOverview(caseData.id), loadLocalMeasurements(caseData.id) ? casePageApi.listMeasurements(caseData.id) : null])
      return { loaded, unsaved: saved !== null && hasUnsavedMeasurements(caseData.id, saved) }
    },
    ({ loaded, unsaved }) => {
      setOverview(loaded)
      setUnsaved(unsaved)
      setError('')
    },
    (failure) => setError(errorMessage(failure)),
  )

  return (
    <div className="design-overview">
      <ErrorText message={error} />
      {!overview && !error && <p className="muted">載入中…</p>}
      {(overview || error) && designRows(caseData, overview, todayInTaipei(), unsaved).map((group) => <RowGroup key={group.title} group={group} onShowTab={onShowTab} />)}
      {skippable.length > 0 && <UnneededSteps caseId={caseData.id} steps={skippable} onChanged={onChanged} />}
      {stage && !stage.dismissed && <QuoteBar caseId={caseData.id} stage={stage} />}
    </div>
  )
}

export default DesignOverview
