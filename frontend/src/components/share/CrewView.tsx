import { useContext, useState } from 'react'
import { api, crewVisitCalendarUrl } from '../../api/client.ts'
import type { ShareCrew } from '../../api/types.ts'
import { crewPayAckPending } from '../../lib/crewPay.ts'
import { formatDateTime, todayInTaipei } from '../../lib/format.ts'
import { SignerNameContext } from '../../lib/signerName.ts'
import { offDaysBetween, offDaysText } from '../../lib/workCalendar.ts'
import AddToCalendarLink from './AddToCalendarLink.tsx'
import ConfirmForm from './ConfirmForm.tsx'
import DayRangeText from './DayRangeText.tsx'
import CrewDrawingUpdates from './CrewDrawingUpdates.tsx'
import CrewDrawings, { OwnDrawings, SeenDrawings } from './CrewDrawings.tsx'
import CrewDone from './CrewDone.tsx'
import CrewRework, { DoneReviewNotice } from './CrewRework.tsx'
import { crewReviewState } from '../../lib/crewDoneReview.ts'
import CrewNeighbors from './CrewNeighbors.tsx'
import CoverHoldNotice from './CoverHoldNotice.tsx'
import CrewHandoffs from './CrewHandoffs.tsx'
import CrewLabor from './CrewLabor.tsx'
import CrewPayAck from './CrewPayAck.tsx'
import CrewPhotoList from './CrewPhotoList.tsx'
import { openCrewPhotoList } from './crewPhotoListId.ts'
import { type CrewPhotoItems, useCrewPhotoItems } from './useCrewPhotoItems.ts'
import { missingPhotoItems } from '../../lib/photoLists.ts'
import CrewWork from './CrewWork.tsx'
import CrewReschedule, { RescheduleNotice } from './CrewReschedule.tsx'
import CrewSignerBar from './CrewSignerBar.tsx'
import CrewSignerProvider from './CrewSignerProvider.tsx'
import CrewIssues, { CrewIssueEntry } from './CrewIssues.tsx'
import CrewRequests from './CrewRequests.tsx'
import CrewMaterials from './CrewMaterials.tsx'
import CrewSelections from './CrewSelections.tsx'
import CrewClaims, { ClaimOffer, ReturnedClaimsNotice } from './CrewClaims.tsx'
import PunchFixList from './PunchFixList.tsx'
import SiteMapLink from './SiteMapLink.tsx'
import type { UpdateProps } from './updateProps.ts'

type CrewStage = 'pending' | 'confirmed' | 'done'

type CrewBadge = CrewStage | 'rework' | 'accepted'

function crewStage(crew: ShareCrew): CrewStage {
  if (crew.doneAt) {
    return 'done'
  }
  return crew.confirmedAt ? 'confirmed' : 'pending'
}

const stageLabels: Record<CrewBadge, { text: string; badge: string }> = {
  pending: { text: '請確認能否進場', badge: 'warning' },
  confirmed: { text: '已確認進場', badge: 'confirmed' },
  done: { text: '已回報完工', badge: 'confirmed' },
  rework: { text: '請補做', badge: 'warning' },
  accepted: { text: '已確認完工', badge: 'confirmed' },
}

function crewBadge(crew: ShareCrew): CrewBadge {
  const review = crewReviewState(crew)
  if (review === 'rework') {
    return 'rework'
  }
  return review === 'confirmed' ? 'accepted' : crewStage(crew)
}

function PhotosToTake({ photos }: { photos: CrewPhotoItems }) {
  const missing = missingPhotoItems(photos.items).length
  if (missing === 0) {
    return null
  }
  const total = photos.items.length
  return (
    <button type="button" className="button button--secondary no-print" onClick={openCrewPhotoList}>
      封起來前要拍照 {total} 項{missing < total && `，還差 ${missing} 項`}
    </button>
  )
}

function CrewSummary({ token, crew, address, photos }: { token: string; crew: ShareCrew; address: string; photos: CrewPhotoItems }) {
  const stage = stageLabels[crewBadge(crew)]
  return (
    <section className="crew-hero" aria-label="進場資訊">
      <p className="crew-hero__trade">
        {crew.trade}
        {crew.crewName && `・${crew.crewName}`}
        <span className={`badge badge--${stage.badge}`}>{stage.text}</span>
      </p>
      <p className="crew-hero__dates">
        <DayRangeText startsOn={crew.startsOn} endsOn={crew.endsOn} />
      </p>
      {crew.sundayWork && <p className="crew-hero__sunday">週日也上工</p>}
      {!crew.doneAt && <PhotosToTake photos={photos} />}
      <SiteMapLink address={address} />
      {!crew.doneAt && <AddToCalendarLink href={crewVisitCalendarUrl(token)} label="把進場日期加入行事曆" />}
    </section>
  )
}

function EntryConfirm({ token, crew, onUpdated }: UpdateProps & { crew: ShareCrew }) {
  if (crew.doneAt) {
    return null
  }
  if (!crew.confirmedAt) {
    return (
      <ConfirmForm
        label="可以進場，確認"
        compactName
        hint={crew.reschedule ? '設計師回覆前，原本的日期也可以的話，直接確認即可。' : '日期不行，請按下面「無法如期進場」。'}
        onConfirm={(name) => api.confirmShare(token, name)}
        onUpdated={onUpdated}
      />
    )
  }
  return (
    <>
      <p className="notice notice--done">
        {crew.confirmedBy} 已於 {formatDateTime(crew.confirmedAt)} 確認可以進場
      </p>
      {crewPayAckPending(crew) && (
        <p className="notice notice--warning" role="status">
          還差一步：請按下面的 <a href="#crew-pay-ack">「工錢我同意」</a>
        </p>
      )}
    </>
  )
}

type NextStepProps = UpdateProps & { crew: ShareCrew; photos: CrewPhotoItems; claimOffered: boolean; onFinished: () => void; onOfferDismiss: () => void }

function CrewNextStep({ token, crew, photos, onUpdated, claimOffered, onFinished, onOfferDismiss }: NextStepProps) {
  const stage = crewStage(crew)
  if (stage === 'done') {
    return (
      <>
        {claimOffered && <ClaimOffer token={token} crew={crew} onUpdated={onUpdated} onDismiss={onOfferDismiss} />}
        <DoneReviewNotice token={token} crew={crew} />
        <CrewDone token={token} crew={crew} onUpdated={onUpdated} />
        <CrewPhotoList key="photos" token={token} photos={photos} done open />
      </>
    )
  }
  const working = stage === 'confirmed' && crew.startsOn <= todayInTaipei()
  const finish = <CrewDone key="done" token={token} crew={crew} onUpdated={onUpdated} prominent={working} onFinished={onFinished} missingPhotos={missingPhotoItems(photos.items)} photosUploading={photos.uploading} />
  const photoList = <CrewPhotoList key="photos" token={token} photos={photos} done={false} open={working} />
  return (
    <section className="stack crew-next" aria-label="現在要做的事">
      <RescheduleNotice crew={crew} />
      {working && photoList}
      {working && finish}
      <CrewIssueEntry key="issue" token={token} onUpdated={onUpdated} />
      <CrewReschedule key="reschedule" token={token} crew={crew} onUpdated={onUpdated} />
      {!working && photoList}
      {!working && finish}
    </section>
  )
}

function upcomingOffDays(crew: ShareCrew, today: string): string {
  if (crew.doneAt || !crew.workCalendar) {
    return ''
  }
  const from = crew.startsOn > today ? crew.startsOn : today
  const days = offDaysBetween(crew.workCalendar, from, crew.endsOn).filter((day) => !(crew.sundayWork && day.reason === '週日'))
  return offDaysText(days)
}

function SiteRules({ crew }: { crew: ShareCrew }) {
  const offDays = upcomingOffDays(crew, todayInTaipei())
  if (!crew.siteRules && !crew.workHours && !offDays) {
    return null
  }
  return (
    <section className="notice notice--warning site-rules" aria-label="工地須知">
      <h2>工地須知</h2>
      {crew.workHours && (
        <p>
          <strong>可施工時間：</strong>
          {crew.workHours}
        </p>
      )}
      {offDays && (
        <p>
          <strong>這段期間不能施工：</strong>
          {offDays}
        </p>
      )}
      {crew.siteRules && <p className="pre-wrap">{crew.siteRules}</p>}
    </section>
  )
}

function DesignerNote({ note }: { note: string }) {
  if (!note) {
    return null
  }
  return (
    <section className="notice crew-note" aria-label="注意事項">
      <h2>設計師交代</h2>
      <p className="pre-wrap">{note}</p>
    </section>
  )
}

function CrewView(props: UpdateProps & { crew: ShareCrew; address: string }) {
  return (
    <CrewSignerProvider token={props.token} crew={props.crew}>
      <CrewViewBody {...props} />
    </CrewSignerProvider>
  )
}

function CrewViewBody({ token, crew, address, onUpdated }: UpdateProps & { crew: ShareCrew; address: string }) {
  const [claimOffered, setClaimOffered] = useState(false)
  const photos = useCrewPhotoItems(token, crew.photoItems ?? [])
  const punchItems = crew.punchItems ?? []
  const punchWaiting = punchItems.some((item) => !item.fixReport)
  const signer = useContext(SignerNameContext)
  const punchList = punchItems.length > 0 && <PunchFixList token={token} items={punchItems} crewName={signer.initial} onUpdated={onUpdated} />
  return (
    <section className="stack crew-share">
      <CrewSummary token={token} crew={crew} address={address} photos={photos} />
      <CoverHoldNotice holds={crew.coverHolds ?? []} />
      <CrewRework token={token} crew={crew} onUpdated={onUpdated} />
      <CrewHandoffs token={token} handoffs={crew.previousHandoffs ?? []} />
      <CrewSignerBar />
      <CrewDrawingUpdates token={token} crew={crew} onUpdated={onUpdated} />
      <EntryConfirm token={token} crew={crew} onUpdated={onUpdated} />
      <OwnDrawings token={token} crew={crew} />
      <SeenDrawings crew={crew} />
      <SiteRules crew={crew} />
      <DesignerNote note={crew.note} />
      <CrewPayAck token={token} crew={crew} onUpdated={onUpdated} />
      <CrewLabor token={token} crew={crew} onUpdated={onUpdated} />
      <ReturnedClaimsNotice claims={crew.claims ?? []} />
      {punchWaiting && punchList}
      <CrewNextStep token={token} crew={crew} photos={photos} onUpdated={onUpdated} claimOffered={claimOffered} onFinished={() => setClaimOffered(true)} onOfferDismiss={() => setClaimOffered(false)} />
      {!punchWaiting && punchList}
      <CrewIssues token={token} crew={crew} onUpdated={onUpdated} />
      <CrewSelections token={token} selections={crew.selections ?? []} done={crew.doneAt !== null} />
      <CrewMaterials materials={crew.materials ?? []} />
      <CrewRequests token={token} crew={crew} onUpdated={onUpdated} />
      <CrewClaims token={token} crew={crew} onUpdated={onUpdated} />
      <CrewWork trade={crew.trade} work={crew.work} done={crew.doneAt ? { unfinishedKeys: crew.unfinished.map((item) => item.key) } : undefined} />
      <CrewDrawings token={token} crew={crew} />
      <CrewNeighbors crew={crew} />
    </section>
  )
}

export default CrewView
