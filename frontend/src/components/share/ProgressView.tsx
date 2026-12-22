import { sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import { useState } from 'react'
import { Link } from 'react-router'
import { flushSync } from 'react-dom'
import type { ShareView, Studio, WorkCalendar } from '../../api/types.ts'
import FinishChangeSummary from './FinishChangeSummary.tsx'
import { todayInTaipei } from '../../lib/format.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import ClientRequestSection from './ClientRequestSection.tsx'
import ClientTodos from './ClientTodos.tsx'
import ClientSuppliedItems from './ClientSuppliedItems.tsx'
import BeforeAfterAlbum from './BeforeAfterAlbum.tsx'
import ClientFeedbackCard from './ClientFeedbackCard.tsx'
import OnsiteAppointments from './OnsiteAppointments.tsx'
import DesignProgress from './DesignProgress.tsx'
import OpenDesignSteps from './OpenDesignSteps.tsx'
import DocumentList from './DocumentList.tsx'
import PaymentOverview from './PaymentOverview.tsx'
import RepairSection from './RepairSection.tsx'
import ScheduleChart from './ScheduleChart.tsx'
import StageCard from './StageCard.tsx'
import type { UpdateProps } from './updateProps.ts'
import WarrantyCard from './WarrantyCard.tsx'
import WeekAhead from './WeekAhead.tsx'
import CareGuideSection from './CareGuideSection.tsx'
import { ClientDocumentDetail, ClientDocumentList } from './ProgressDocuments.tsx'
import { useOpenedDocument } from '../../lib/clientDocuments.ts'
import { handoverSignedLine } from '../../lib/handover.ts'
import { isAutoStopSummary, stopReasonLabel } from '../../lib/stopDays.ts'

type ProgressViewProps = UpdateProps & {
  progress: NonNullable<ShareView['progress']>
  studio?: Studio
  finishOn?: string
  calendar?: WorkCalendar
}

function ProgressView({ token, progress, studio, finishOn, calendar, onUpdated }: ProgressViewProps) {
  const [reporting, setReporting] = useState(false)
  const [opened, openDocument, closeDocument] = useOpenedDocument()
  const startReport = () => {
    flushSync(() => setReporting(true))
    document.getElementById('repair-section')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }
  const todoTokens = new Set(progress.todos.flatMap((todo) => (todo.token ? [todo.token] : [])))
  if (opened) {
    return <ClientDocumentDetail token={token} progress={progress} opened={opened} finishOn={finishOn} calendar={calendar} onClose={closeDocument} />
  }
  const designSteps = progress.designSteps ?? []
  const openDesignSteps = progress.openDesignSteps ?? []
  const designChanges = progress.designDateChanges ?? []
  const showsSiteLogs = designSteps.length === 0 || progress.siteLogs.length > 0
  return (
    <section className="stack">
      {designSteps.length > 0 && <DesignProgress token={token} steps={designSteps} changes={designChanges} todos={progress.todos} today={todayInTaipei()} onUpdated={onUpdated} />}
      {progress.stage && <StageCard stage={progress.stage} />}
      {progress.handoverSignedAt && <p className="notice">{handoverSignedLine(progress.handoverSignedAt)}</p>}
      {progress.acceptedAt && (
        <Link className="button button--secondary" to={`/s/${token}/closing`}>
          結案資料（保固卡、點交、圖面、付款紀錄）
        </Link>
      )}
      <WeekAhead days={progress.weekAhead ?? []} upcoming={progress.upcoming} />
      {openDesignSteps.length > 0 && <OpenDesignSteps token={token} steps={openDesignSteps} changes={designChanges} today={todayInTaipei()} onUpdated={onUpdated} />}
      <OnsiteAppointments token={token} appointments={progress.appointments ?? []} onUpdated={onUpdated} />
      <ClientTodos token={token} todos={progress.todos} doneTasks={progress.doneTasks} onUpdated={onUpdated} />
      <ClientSuppliedItems token={token} items={progress.clientItems ?? []} accepted={Boolean(progress.acceptedAt)} onUpdated={onUpdated} />
      <ClientRequestSection
        token={token}
        requests={progress.requests}
        changeOrders={progress.changeOrders}
        canRequest={progress.canRequest}
        onUpdated={onUpdated}
      />
      <BeforeAfterAlbum token={token} pairs={progress.beforeAfter ?? []} />
      <ClientFeedbackCard token={token} feedback={progress.feedback} onUpdated={onUpdated} />
      {progress.warranty && (
        <WarrantyCard
          warranty={progress.warranty}
          trades={progress.schedule.map((item) => item.trade)}
          studio={studio}
          canRepair={progress.canRepair}
          onReport={startReport}
        />
      )}
      {progress.warranty && <CareGuideSection guides={progress.careGuides ?? []} />}
      <RepairSection
        token={token}
        repairs={progress.repairs}
        canRepair={progress.canRepair}
        reporting={reporting}
        promptElsewhere={progress.warranty !== null}
        onReportingChange={setReporting}
        onUpdated={onUpdated}
      />
      <ScheduleChart items={progress.schedule} today={todayInTaipei()} />
      <DocumentList token={token} documents={progress.documents} revisions="approval" />
      {!progress.acceptedAt && (
        <FinishChangeSummary changes={progress.finishChanges} finishOn={finishOn} schedule={progress.schedule} today={todayInTaipei()} />
      )}
      <PaymentOverview money={progress.money} listedTokens={todoTokens} />
      <ClientDocumentList lists={[progress.needs, progress.outlets].filter((list) => list !== undefined)} designAgreement={progress.designAgreement} proposals={progress.proposals ?? []} quote={progress.quote ?? null} changeOrders={progress.changeOrders} onOpen={openDocument} />
      {progress.selections.length > 0 && (
        <>
          <h2>已確認的選材</h2>
          <ul className="group">
            {progress.selections.map((selection) => {
              const title = [selection.location, selection.item].filter(Boolean).join('・')
              return (
                <li key={selection.id} className="group__item">
                  <span className="group__title">{title}</span>
                  <span>{selection.spec}</span>
                  {selection.photoIds.length > 0 && (
                    <div className="photo-grid">
                      {selection.photoIds.map((id) => (
                        <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
                          <img src={thumbUrl(sharePhotoUrl(token, id))} alt={`${title} 樣品照片`} loading="lazy" />
                        </a>
                      ))}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
      {showsSiteLogs && <h2>施工日誌</h2>}
      {showsSiteLogs && progress.siteLogs.length === 0 && <p className="empty">尚無日誌。</p>}
      {progress.siteLogs.length > 0 && (
        <ul className="group">
          {progress.siteLogs.map((log) => (
            <li key={log.id} className="group__item">
              <strong>{formatPlanDay(log.logDate)}</strong>
              {log.stopReason && (
                <>
                  {' '}
                  <span className="badge">停工：{stopReasonLabel(log.stopReason)}</span>
                </>
              )}
              {!isAutoStopSummary(log) && <p className="pre-wrap">{log.summary}</p>}
              {log.photoIds.length > 0 && (
                <div className="photo-grid">
                  {log.photoIds.map((id) => (
                    <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
                      <img src={thumbUrl(sharePhotoUrl(token, id))} alt={`${log.logDate} 施工照片`} loading="lazy" />
                    </a>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default ProgressView
