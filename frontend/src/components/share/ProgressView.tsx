import { type ReactNode, Suspense, useState } from 'react'
import { Link } from 'react-router'
import { flushSync } from 'react-dom'
import type { ShareView, Studio, WorkCalendar } from '../../api/types.ts'
import { repairSectionId, warrantyCardId } from '../../lib/afterAcceptance.ts'
import { useOpenedDocument } from '../../lib/clientDocuments.ts'
import { agreedDesignPath } from '../../lib/share.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { handoverSignedLine } from '../../lib/handover.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import { designLines, progressPhotos } from '../../lib/progressPhotos.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import { finishCountdown, scheduleNews } from '../../lib/homeProgress.ts'
import { longestWarranty } from '../../lib/warranty.ts'
import { isFresh } from '../../lib/weekStory.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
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
import FoldLink from './FoldLink.tsx'
import FinishChangeSummary from './FinishChangeSummary.tsx'
import MoveInArrangements from './MoveInArrangements.tsx'
import MoveInDays from './MoveInDays.tsx'
import OnsiteAppointments from './OnsiteAppointments.tsx'
import OpenDesignSteps from './OpenDesignSteps.tsx'
import PaymentOverview from './PaymentOverview.tsx'
import { ClientDocumentDetail, ClientDocumentList } from './ProgressDocuments.tsx'
import ProgressHero, { type ProgressMasthead } from './ProgressHero.tsx'
import ProgressSiteLogs from './ProgressSiteLogs.tsx'
import RepairSection from './RepairSection.tsx'
import ScheduleChart from './ScheduleChart.tsx'
import ShareFold from './ShareFold.tsx'
import { movingDay } from '../../lib/arrangements.ts'
import { stageDates } from '../../lib/progressStage.ts'
import StageCard from './StageCard.tsx'
import StageTape from './StageTape.tsx'
import { workedTrades } from '../../lib/warranty.ts'
import type { UpdateProps } from './updateProps.ts'
import WarrantyCard from './WarrantyCard.tsx'
import WeekAhead from './WeekAhead.tsx'
import WeeklyStories from './WeeklyStories.tsx'
import '../../styles/finished-home.css'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { glideTo } from '../../lib/reveal.ts'

const PhotoViewer = lazyPage(() => import('../present/PhotoViewer.tsx'))

type Progress = NonNullable<ShareView['progress']>

type ProgressViewProps = UpdateProps & {
  progress: Progress
  studio?: Studio
  finishOn?: string
  calendar?: WorkCalendar
  masthead: ProgressMasthead
  clientName?: string
  children?: ReactNode
}

function repliedName(progress: Progress): string {
  return (progress.appointments ?? []).find((appointment) => appointment.reply)?.reply?.by ?? ''
}

function hasAgreedDesign({ outlets, lights, doors, aircons, cabinets, selections, documents, proposals = [] }: Progress): boolean {
  return Boolean(outlets || lights || doors || aircons || cabinets) || proposals.length > 0 || selections.length > 0 || documents.some((document) => document.approval?.confirmedAt || document.previousApproval)
}

function warrantyLine({ warranty }: Progress): string {
  const longest = warranty && longestWarranty([...warranty.items, warranty])
  return longest && longest.status !== 'expired' ? `保固到 ${formatPlanDay(longest.endsOn)}` : ''
}

function FinishedLines({ acceptedOn, warranty }: { acceptedOn: string; warranty: string }) {
  return (
    <>
      <p className="finished-home__headline">
        完工了<span>{acceptedOn}</span>
      </p>
      {warranty && (
        <p>
          <FoldLink className="finished-home__warranty" to={warrantyCardId}>
            {warranty}，看保固與報修
          </FoldLink>
        </p>
      )}
    </>
  )
}

function ProgressView({ token, progress, studio, finishOn, calendar, masthead, clientName = '', children, onUpdated }: ProgressViewProps) {
  const [reporting, setReporting] = useState(false)
  const [opened, openDocument, closeDocument] = useOpenedDocument()
  const signer = useClientSignerFieldState(repliedName(progress), clientName)
  useSectionHash(!opened)
  useReturnedFrom()
  const viewing = usePhotoViewing()
  const startReport = () => {
    flushSync(() => setReporting(true))
    glideTo(document.getElementById(repairSectionId), { block: 'start' })
  }
  if (opened) {
    return (
      <section className="stack">
        <ProgressHero token={token} masthead={masthead} onOpen={viewing.open} />
        {children}
        <ClientDocumentDetail token={token} progress={progress} opened={opened} finishOn={finishOn} calendar={calendar} onClose={closeDocument} />
      </section>
    )
  }
  const todoTokens = new Set(progress.todos.flatMap((todo) => (todo.token ? [todo.token] : [])))
  const designSteps = progress.designSteps ?? []
  const stage = progress.stage && designSteps.length > 0 ? stageDates(progress.stage) : progress.stage
  const openDesignSteps = progress.openDesignSteps ?? []
  const today = todayInTaipei()
  const accepted = Boolean(progress.acceptedAt)
  const design = designLines(designSteps, today)
  const home = { ...progress, finishOn }
  const news = scheduleNews(home, today)
  const weekly = progress.weekly ?? []
  const inStory = new Set(!accepted && weekly[0] && isFresh(weekly[0], today) ? weekly[0].photos.map(({ photoId }) => photoId) : [])
  const stories = weekly.length > 0 && <WeeklyStories token={token} reports={weekly} schedule={progress.schedule} today={today} accepted={accepted} onOpen={viewing.open} />
  const photos = progressPhotos(progress.photo, progress.siteLogs, weekly)
  const viewed = photos.findIndex(({ item }) => item.id === viewing.viewed)
  const building = progress.stage?.phase !== 'not_started' && designSteps.length === 0
  const logs = ((building && !accepted) || progress.siteLogs.length > 0) && <ProgressSiteLogs token={token} logs={progress.siteLogs} shownAbove={inStory} onOpen={viewing.open} />
  const visits = <OnsiteAppointments token={token} appointments={progress.appointments ?? []} onUpdated={onUpdated} />
  const album = <BeforeAfterAlbum token={token} pairs={progress.beforeAfter ?? []} />
  const feedback = <ClientFeedbackCard token={token} feedback={progress.feedback} onUpdated={onUpdated} />
  const warranty = (
    <>
      {progress.warranty && (
        <>
          <WarrantyCard
            warranty={progress.warranty}
            trades={workedTrades(progress)}
            studio={studio}
            canRepair={progress.canRepair}
            onReport={startReport}
          />
          <CareGuideSection guides={progress.careGuides ?? []} />
        </>
      )}
      <RepairSection
        token={token}
        rooms={progress.rooms}
        repairs={progress.repairs}
        canRepair={progress.canRepair}
        reporting={reporting}
        promptElsewhere={progress.warranty !== null}
        onReportingChange={setReporting}
        onUpdated={onUpdated}
      />
    </>
  )
  const agreed = (
    <>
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
        lists={[progress.needs, progress.outlets, progress.lights, progress.doors, progress.aircons, progress.cabinets].filter((list) => list !== undefined)}
        designAgreement={progress.designAgreement}
        constructionContract={progress.constructionContract}
        proposals={progress.proposals ?? []}
        quote={progress.quote ?? null}
        changeOrders={progress.changeOrders}
        onOpen={openDocument}
      />
      <ConfirmedSelections token={token} selections={progress.selections} />
    </>
  )
  const heading = accepted ? { ...masthead, period: '' } : masthead
  const todos = (
    <ClientTodos
      token={token}
      todos={accepted ? progress.todos.filter(({ kind }) => kind !== 'feedback') : progress.todos}
      doneTasks={progress.doneTasks}
      appointments={progress.appointments}
      designChanges={progress.designDateChanges}
      money={progress.money}
      accepted={accepted}
      onUpdated={onUpdated}
    >
      {accepted ? (
        warranty
      ) : (
        <>
          {stories}
          {progress.siteLogs.length > 0 && logs}
        </>
      )}
    </ClientTodos>
  )
  const money = <PaymentOverview money={progress.money} listedTokens={todoTokens} hasAccount={Boolean(studio?.bankAccount)} />
  const handedOver = progress.handoverSignedAt && <p className="notice">{handoverSignedLine(progress.handoverSignedAt)}</p>
  const newsLine = !accepted && news && (
    <p className="progress-hero__news">
      {news}
      {progress.schedule.length > 0 && <FoldLink to="schedule-chart-title">看新的日期</FoldLink>}
    </p>
  )
  const schedule = <ScheduleChart items={progress.schedule} today={today} finishOn={finishOn} />
  const extras = (
    <>
      <ClientItemSizes token={token} items={progress.clientItems ?? []} onUpdated={onUpdated} />
      <ClientSuppliedItems token={token} items={progress.clientItems ?? []} accepted={accepted} onUpdated={onUpdated} />
      <ClientRequestSection token={token} requests={progress.requests} changeOrders={progress.changeOrders} canRequest={progress.canRequest} onUpdated={onUpdated} />
    </>
  )
  return (
    <SharedSignerFieldContext.Provider value={signer}>
      <section className="stack progress-page">
        <ProgressHero token={token} masthead={heading} photo={progress.photo} onOpen={viewing.open} news={newsLine}>
          <div className="progress-hero__stage">
            {accepted ? (
              <>
                <FinishedLines acceptedOn={masthead.period} warranty={warrantyLine(progress)} />
                <StageTape percent={100} />
              </>
            ) : (
              <>
                {design && (
                  <>
                    <p className="stage-card__headline">{design.now}</p>
                    {design.next && <p>{design.next}</p>}
                  </>
                )}
                {stage && <StageCard stage={stage} note={warrantyLine(progress)} countdown={design ? '' : finishCountdown(home, today)} className={design ? 'stage-card--quiet' : ''} />}
                {!stage && design && <StageTape percent={0} />}
              </>
            )}
          </div>
        </ProgressHero>
        {children}
        {todos}
        {accepted ? (
          <>
            {handedOver}
            {money}
            {visits}
            {feedback}
            <section className="stack finished-home__part" aria-labelledby="finished-papers-title">
              <h2 id="finished-papers-title">完工資料</h2>
              {album}
              <Link className="group__link measure-link" to={`/s/${token}/closing`}>
                <span className="group__main">
                  <span className="group__title">結案資料</span>
                  <span className="muted">保固卡、點交、圖面、付款紀錄，可以列印</span>
                </span>
                <span className="chevron" aria-hidden="true">
                  ›
                </span>
              </Link>
              {agreed}
            </section>
            <section className="stack finished-home__part" aria-labelledby="finished-history-title">
              <h2 id="finished-history-title">施工過程</h2>
              {schedule}
              {extras}
              {stories}
              {logs}
            </section>
          </>
        ) : (
          <>
            {designSteps.length > 0 && <DesignProgress steps={designSteps} today={today} />}
            {progress.siteLogs.length === 0 && logs}
            <FinishChangeSummary changes={progress.finishChanges} finishOn={finishOn} schedule={progress.schedule} today={today} />
            {handedOver}
            <WeekAhead days={progress.weekAhead ?? []} upcoming={progress.upcoming} appointments={progress.appointments ?? []} />
            <MoveInDays items={progress.moveIn ?? []} today={today} />
            <MoveInArrangements token={token} arrangements={progress.arrangements ?? []} movingOn={movingDay(progress.moveIn ?? [])} today={today} onUpdated={onUpdated} />
            {visits}
            {schedule}
            {openDesignSteps.length > 0 && <OpenDesignSteps steps={openDesignSteps} today={today} />}
            {money}
            {extras}
            {album}
            {feedback}
            {warranty}
            <div className="stack progress-page__papers">{agreed}</div>
          </>
        )}
        {viewed >= 0 && (
          <Suspense fallback={null}>
            <PhotoViewer photos={photos} start={viewed} photoSrc={(id) => sharePhotoUrl(token, id)} onClose={viewing.close} />
          </Suspense>
        )}
      </section>
    </SharedSignerFieldContext.Provider>
  )
}

export default ProgressView
