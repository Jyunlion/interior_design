import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import type { Case, DesignOverview as Overview, DesignStage, DesignStageStep, Measurement } from '../../api/types.ts'
import type { CaseTabTarget } from '../../lib/caseTabs.ts'
import { designRows, type DesignRow } from '../../lib/designOverview.ts'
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

function OverviewRow({ row, onShowTab }: { row: DesignRow; onShowTab: Props['onShowTab'] }) {
  const { opens, title, text, mark } = row
  const body: ReactNode = (
    <>
      <span className="design-row__mark" aria-hidden="true">
        {mark === 'done' ? '✓' : ''}
      </span>
      <span className="design-row__title">{title}</span>
      <span className="design-row__state">{text}</span>
      <span className="chevron" aria-hidden="true">
        ›
      </span>
    </>
  )
  const className = `design-row design-row--${mark}`
  return 'to' in opens ? (
    <Link className={className} to={opens.to}>
      {body}
    </Link>
  ) : (
    <button type="button" className={className} onClick={() => onShowTab(opens.tab)}>
      {body}
    </button>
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
      {designRows(caseData, overview, todayInTaipei(), unsaved).map(({ title, rows }) => (
        <section key={title} aria-label={title}>
          <h2 className="design-overview__title">{title}</h2>
          <ul className="group">
            {rows.map((row) => (
              <li key={row.key}>
                <OverviewRow row={row} onShowTab={onShowTab} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {skippable.length > 0 && <UnneededSteps caseId={caseData.id} steps={skippable} onChanged={onChanged} />}
      {stage && !stage.dismissed && <QuoteBar caseId={caseData.id} stage={stage} />}
    </div>
  )
}

export default DesignOverview
