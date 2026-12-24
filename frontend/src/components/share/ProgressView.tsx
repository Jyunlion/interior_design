import { useState } from 'react'
import { Link } from 'react-router'
import { flushSync } from 'react-dom'
import type { ShareView, Studio, WorkCalendar } from '../../api/types.ts'
import { useOpenedDocument } from '../../lib/clientDocuments.ts'
import { agreedDesignPath } from '../../lib/share.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { handoverSignedLine } from '../../lib/handover.ts'
import { useReturnedFrom } from '../../lib/progressVisit.ts'
import { SharedSignerFieldContext, useClientSignerFieldState } from '../../lib/signerName.ts'
import { useSectionHash } from '../../lib/useSectionHash.ts'
import BeforeAfterAlbum from './BeforeAfterAlbum.tsx'
import CareGuideSection from './CareGuideSection.tsx'
import ClientFeedbackCard from './ClientFeedbackCard.tsx'
import ClientRequestSection from './ClientRequestSection.tsx'
import ClientItemSizes from './ClientItemSizes.tsx'
import ClientSuppliedItems from './ClientSuppliedItems.tsx'
import ClientTodos from './ClientTodos.tsx'
import ConfirmedSelections from './ConfirmedSelections.tsx'
import DesignProgress from './DesignProgress.tsx'
import DocumentList from './DocumentList.tsx'
import FinishChangeSummary from './FinishChangeSummary.tsx'
import OnsiteAppointments from './OnsiteAppointments.tsx'
import OpenDesignSteps from './OpenDesignSteps.tsx'
import PaymentOverview from './PaymentOverview.tsx'
import { ClientDocumentDetail, ClientDocumentList } from './ProgressDocuments.tsx'
import ProgressSiteLogs from './ProgressSiteLogs.tsx'
import RepairSection from './RepairSection.tsx'
import ScheduleChart from './ScheduleChart.tsx'
import ShareFold from './ShareFold.tsx'
import { stageDates } from '../../lib/progressStage.ts'
import StageCard from './StageCard.tsx'
import type { UpdateProps } from './updateProps.ts'
import WarrantyCard from './WarrantyCard.tsx'
import WeekAhead from './WeekAhead.tsx'

type Progress = NonNullable<ShareView['progress']>

type ProgressViewProps = UpdateProps & {
  progress: Progress
  studio?: Studio
  finishOn?: string
  calendar?: WorkCalendar
}

function repliedName(progress: Progress): string {
  return (progress.appointments ?? []).find((appointment) => appointment.reply)?.reply?.by ?? ''
}

function hasAgreedDesign({ outlets, cabinets, selections, documents, proposals = [] }: Progress): boolean {
  return Boolean(outlets || cabinets) || proposals.length > 0 || selections.length > 0 || documents.some((document) => document.approval?.confirmedAt || document.previousApproval)
}

function ProgressView({ token, progress, studio, finishOn, calendar, onUpdated }: ProgressViewProps) {
  const [reporting, setReporting] = useState(false)
  const [opened, openDocument, closeDocument] = useOpenedDocument()
  const signer = useClientSignerFieldState(repliedName(progress))
  useSectionHash(!opened)
  const returnedFrom = useReturnedFrom()
  const startReport = () => {
    flushSync(() => setReporting(true))
    document.getElementById('repair-section')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }
  if (opened) {
    return <ClientDocumentDetail token={token} progress={progress} opened={opened} finishOn={finishOn} calendar={calendar} onClose={closeDocument} />
  }
  const todoTokens = new Set(progress.todos.flatMap((todo) => (todo.token ? [todo.token] : [])))
  const designSteps = progress.designSteps ?? []
  const stage = progress.stage && designSteps.length > 0 ? stageDates(progress.stage) : progress.stage
  const openDesignSteps = progress.openDesignSteps ?? []
  const today = todayInTaipei()
  return (
    <SharedSignerFieldContext.Provider value={signer}>
      <section className="stack">
        <ClientTodos
          token={token}
          todos={progress.todos}
          doneTasks={progress.doneTasks}
          appointments={progress.appointments}
          designChanges={progress.designDateChanges}
          accepted={Boolean(progress.acceptedAt)}
          returnedFrom={returnedFrom}
          onUpdated={onUpdated}
        />
        {designSteps.length > 0 && <DesignProgress steps={designSteps} today={today} />}
        {stage && <StageCard stage={stage} />}
        {!progress.acceptedAt && <FinishChangeSummary changes={progress.finishChanges} finishOn={finishOn} schedule={progress.schedule} today={today} />}
        {progress.handoverSignedAt && <p className="notice">{handoverSignedLine(progress.handoverSignedAt)}</p>}
        {progress.acceptedAt && (
          <Link className="button button--secondary" to={`/s/${token}/closing`}>
            結案資料（保固卡、點交、圖面、付款紀錄）
          </Link>
        )}
        <WeekAhead days={progress.weekAhead ?? []} upcoming={progress.upcoming} />
        <OnsiteAppointments token={token} appointments={progress.appointments ?? []} onUpdated={onUpdated} />
        <ScheduleChart items={progress.schedule} today={today} />
        {openDesignSteps.length > 0 && <OpenDesignSteps steps={openDesignSteps} today={today} />}
        {(designSteps.length === 0 || progress.siteLogs.length > 0) && <ProgressSiteLogs token={token} logs={progress.siteLogs} />}
        <ClientItemSizes token={token} items={progress.clientItems ?? []} onUpdated={onUpdated} />
        <ClientSuppliedItems token={token} items={progress.clientItems ?? []} accepted={Boolean(progress.acceptedAt)} onUpdated={onUpdated} />
        <ClientRequestSection token={token} requests={progress.requests} changeOrders={progress.changeOrders} canRequest={progress.canRequest} onUpdated={onUpdated} />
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
        <PaymentOverview money={progress.money} listedTokens={todoTokens} />
        {hasAgreedDesign(progress) && (
          <Link className="group__link measure-link" to={agreedDesignPath(token)}>
            <span className="group__main">
              <span className="group__title">定案內容</span>
              <span className="muted">您確認過的提案、選材、櫃體和插座，可以列印</span>
            </span>
            <span className="chevron" aria-hidden="true">
              ›
            </span>
          </Link>
        )}
        {progress.documents.length > 0 && (
          <ShareFold id="client-drawings-title" title="圖面與合約" meta={`${progress.documents.length} 份`}>
            <DocumentList token={token} documents={progress.documents} heading="" revisions="approval" plans={progress.plans} />
          </ShareFold>
        )}
        <ClientDocumentList
          lists={[progress.needs, progress.outlets, progress.cabinets].filter((list) => list !== undefined)}
          designAgreement={progress.designAgreement}
          constructionContract={progress.constructionContract}
          proposals={progress.proposals ?? []}
          quote={progress.quote ?? null}
          changeOrders={progress.changeOrders}
          onOpen={openDocument}
        />
        <ConfirmedSelections token={token} selections={progress.selections} />
      </section>
    </SharedSignerFieldContext.Provider>
  )
}

export default ProgressView
