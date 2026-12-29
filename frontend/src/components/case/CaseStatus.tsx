import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import type { Case } from '../../api/types.ts'
import { caseStatusLine, notesTitle, quietPermit, warrantyText } from '../../lib/caseStatus.ts'
import { visibleDesignStage } from '../../lib/designStage.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { handoverSignedLine } from '../../lib/handover.ts'
import { planStatus } from '../../lib/plannedDates.ts'
import { designerStageLine, firstCrewStage } from '../../lib/progressStage.ts'
import { noStopFacts } from '../../lib/stopDays.ts'
import CaseBudget from '../CaseBudget.tsx'
import Money from '../Money.tsx'
import TapeMeasure from '../TapeMeasure.tsx'
import CaseFinishChanges from './CaseFinishChanges.tsx'
import CaseRefundLine from './CaseRefundLine.tsx'
import CaseStopDays from './CaseStopDays.tsx'
import '../../styles/case-status.css'
import { netReceived } from '../../lib/refundText.ts'
import { caseFormPath } from '../../lib/casePlaces.ts'

type Props = { caseData: Case; moneyShown: boolean; contractShown: boolean; onShowChanges: () => void }

function CaseStatus({ caseData, moneyShown, contractShown, onShowChanges }: Props) {
  const [stops, setStops] = useState(noStopFacts)
  const justSaved = (useLocation().state as { finishChangeSaved?: boolean } | null)?.finishChangeSaved === true
  const { summary } = caseData
  const stageLine = visibleDesignStage(caseData) && caseData.stage ? firstCrewStage(caseData.stage) : caseData.stage
  const line = caseStatusLine(caseData, todayInTaipei(), stops)
  const plan = planStatus(caseData, todayInTaipei())
  const permit = quietPermit(caseData)
  const warranty = warrantyText(caseData)
  const changeTotal = summary.approvedChangeTotal + summary.pendingChangeTotal
  return (
    <section className="case-status" aria-label="進度與收款">
      {stageLine && stageLine.phase !== 'accepted' && (
        <p className="case-status__stage" role="group" aria-label="工程階段">
          {designerStageLine(stageLine, caseData.unscheduledTrades)}
        </p>
      )}
      {caseData.handoverSignedAt && <p className="case-status__stage">{handoverSignedLine(caseData.handoverSignedAt)}</p>}
      {summary.contractTotal > 0 && moneyShown && <TapeMeasure label="已收" total={summary.contractTotal} filled={netReceived(summary)} totalShown={contractShown} />}
      {summary.contractTotal > 0 && moneyShown && <CaseRefundLine summary={summary} />}
      <details className="case-status__more" hidden={!line} open={justSaved || undefined}>
        <summary>
          <span className={line?.warning ? 'text-warning' : 'muted'}>{line?.text}</span>
        </summary>
        <div className="case-status__facts">
          {plan && plan.text !== line?.text && <p className={plan.late ? 'text-warning' : 'muted'}>{plan.text}</p>}
          <CaseFinishChanges caseData={caseData} />
          <CaseStopDays caseId={caseData.id} finishOn={caseData.finishOn} calendar={caseData.workCalendar} onFacts={setStops} />
          <CaseBudget caseData={caseData} onShowChanges={onShowChanges} />
          {(summary.designPaidTotal ?? 0) > 0 && (
            <p className="muted">
              另收設計費 <Money amount={summary.designPaidTotal ?? 0} />，不計入工程款{caseData.budget && caseData.budgetQuote ? '和預算' : ''}
            </p>
          )}
          {changeTotal !== 0 && (
            <p className={summary.changeOrderWarning ? 'text-warning' : 'muted'}>
              {summary.pendingChangeTotal !== 0 ? '追加減（含待簽）' : '追加減'} <Money amount={changeTotal} />，佔原報價 {summary.changeOrderPercent.toFixed(1)}%
            </p>
          )}
          {warranty && warranty !== line?.text && <p className="muted">{warranty}</p>}
          {permit && (
            <p className="muted">
              {permit.text}
              {caseData.permitStage !== 'certified' && (
                <>
                  {' '}
                  <Link to={caseFormPath(caseData.id, 'permit')}>更新許可進度</Link>
                </>
              )}
            </p>
          )}
          {caseData.notes?.trim() && (
            <div>
              {line?.text !== notesTitle && <strong>{notesTitle}</strong>}
              <p className="pre-wrap">{caseData.notes.trim()}</p>
            </div>
          )}
        </div>
      </details>
    </section>
  )
}

export default CaseStatus
