import { Fragment, type ReactNode, type RefObject, useContext, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { ShareCrew, ShareCrewIssue, ShareCrewLabor } from '../../api/types.ts'
import { asksEveryDay } from '../../lib/leaveSite.ts'
import { crewShareApi } from '../../api/crewShare.ts'
import { inOrder } from '../../api/inOrder.ts'
import { taipeiDay } from '../../lib/dateText.ts'
import { type CrewBlock, type CrewFocus, afterDoneClaim, claimWaitText, crewDefectsFirst, crewFocus, crewLayout, doneWaitText, hasStarted, pastLastDay } from '../../lib/crewFocus.ts'
import { crewHolds } from '../../lib/crewHolds.ts'
import { crewIssuePayTexts, issueLabel } from '../../lib/crewIssues.ts'
import { offersClaim } from '../../lib/crewClaims.ts'
import { crewPayAckPending } from '../../lib/crewPay.ts'
import { daysBetween } from '../../lib/todos.ts'
import { openFold } from '../../lib/openFold.ts'
import { revealHeading } from '../../lib/reveal.ts'
import { formatDateTime, timeInTaipei, todayInTaipei } from '../../lib/format.ts'
import { SignerNameContext } from '../../lib/signerName.ts'
import { useShareConfirm } from '../../lib/sharedPage.ts'
import { offDaysBetween, offDaysText } from '../../lib/workCalendar.ts'
import AddToCalendarLink from './AddToCalendarLink.tsx'
import ConfirmForm from './ConfirmForm.tsx'
import DayRangeText from './DayRangeText.tsx'
import VisitDates from './VisitDates.tsx'
import CrewDrawingUpdates from './CrewDrawingUpdates.tsx'
import CrewContentUpdate from './CrewContentUpdate.tsx'
import CrewDrawings, { OwnDrawings, SeenDrawings } from './CrewDrawings.tsx'
import CrewDone, { CrewDoneReport, type FinishTone } from './CrewDone.tsx'
import CrewBar from './CrewBar.tsx'
import OpenedHere from './OpenedHere.tsx'
import CrewHolds from './CrewHolds.tsx'
import CrewRework, { DoneReviewNotice } from './CrewRework.tsx'
import { crewReviewState } from '../../lib/crewDoneReview.ts'
import CrewNeighbors from './CrewNeighbors.tsx'
import CrewHandoffs from './CrewHandoffs.tsx'
import CrewLabor from './CrewLabor.tsx'
import CrewPayAck from './CrewPayAck.tsx'
import CrewPhotoList from './CrewPhotoList.tsx'
import CrewCabinets from './CrewCabinets.tsx'
import CrewLights from './CrewLights.tsx'
import CrewDoors from './CrewDoors.tsx'
import CrewAircons from './CrewAircons.tsx'
import CrewOutlets from './CrewOutlets.tsx'
import CrewLeave from './CrewLeave.tsx'
import CrewTakeOver from './CrewTakeOver.tsx'
import CrewStandards from './CrewStandards.tsx'
import CrewWork from './CrewWork.tsx'
import CrewWorkOrders from './CrewWorkOrders.tsx'
import CrewReschedule, { RescheduleNotice } from './CrewReschedule.tsx'
import CrewSignerBar from './CrewSignerBar.tsx'
import CrewSignerProvider from './CrewSignerProvider.tsx'
import CrewIssues, { IssueForm } from './CrewIssues.tsx'
import CrewRequests from './CrewRequests.tsx'
import CrewMaterials from './CrewMaterials.tsx'
import CrewSelections from './CrewSelections.tsx'
import { claimableOnceDone } from '../../lib/claimStages.ts'
import CrewClaims, { claimsTitleId, ClaimNow, ClaimOffer, ClaimWait, ReturnedClaimsNotice } from './CrewClaims.tsx'
import { useCrewPhotoItems } from './useCrewPhotoItems.ts'
import PunchFixList from './PunchFixList.tsx'
import TradeIcon from '../TradeIcon.tsx'
import CrewIcon from './CrewIcon.tsx'
import ShareFold from './ShareFold.tsx'
import SiteMapLink from './SiteMapLink.tsx'
import type { Updated, UpdateProps } from './updateProps.ts'
import '../../styles/crew-link.css'
import { crewVisitCalendarUrl } from '../../api/shareUrls.ts'

type CrewStage = 'pending' | 'confirmed' | 'done'

type CrewBadge = CrewStage | 'phoned' | 'late' | 'rework' | 'accepted'

function crewStage(crew: ShareCrew): CrewStage {
  if (crew.doneAt) {
    return 'done'
  }
  return crew.confirmedAt ? 'confirmed' : 'pending'
}

const stageLabels: Record<CrewBadge, { text: string; badge: string }> = {
  pending: { text: '請確認能否進場', badge: 'warning' },
  phoned: { text: '電話裡說好了', badge: 'confirmed' },
  confirmed: { text: '已確認進場', badge: 'confirmed' },
  late: { text: '日期過了，還沒回報完工', badge: 'warning' },
  done: { text: '已回報完工', badge: 'confirmed' },
  rework: { text: '請補做', badge: 'warning' },
  accepted: { text: '已確認完工', badge: 'confirmed' },
}

function crewBadge(crew: ShareCrew, today: string): CrewBadge {
  const review = crewReviewState(crew)
  if (review === 'rework') {
    return 'rework'
  }
  if (pastLastDay(crew, today)) {
    return 'late'
  }
  return review === 'confirmed' ? 'accepted' : crew.confirmedByPhone && !crew.confirmedAt && !crew.doneAt ? 'phoned' : crewStage(crew)
}

function CrewSummary({ crew, address, settled, navigates, ref }: { crew: ShareCrew; address: string; settled: boolean; navigates: boolean; ref?: RefObject<HTMLElement | null> }) {
  const today = todayInTaipei()
  const badge = crewBadge(crew, today)
  const stage = badge === 'confirmed' && crew.arrivedAt ? { text: taipeiDay(crew.arrivedAt) === today ? `${timeInTaipei(crew.arrivedAt)} 到工地` : '施工中', badge: 'confirmed' } : stageLabels[badge]
  return (
    <section ref={ref} tabIndex={ref && -1} className={`crew-hero${settled ? ' crew-hero--settled' : ''}`} aria-label="進場資訊">
      <p className="crew-hero__trade">
        <TradeIcon trade={crew.trade} />
        {crew.trade}
        {crew.crewName && `・${crew.crewName}`}
        <span className={`badge badge--${stage.badge}`}>{stage.text}</span>
      </p>
      <VisitDates dates={crew} before={crew.dateChange} confirmable={!pastLastDay(crew, today)} />
      {crew.sundayWork && <p className="crew-hero__sunday">週日也上工</p>}
      {navigates && <SiteMapLink address={address} tone="small" />}
    </section>
  )
}

function EntryRecord({ crew }: { crew: ShareCrew }) {
  if (crew.doneAt || !crew.confirmedAt) {
    return null
  }
  return (
    <p className="notice notice--done">
      {crew.confirmedBy} 已於 {formatDateTime(crew.confirmedAt)} 確認可以進場
    </p>
  )
}

function LaborToday({ labor, today }: { labor?: ShareCrewLabor | null; today: string }) {
  const reported = labor?.days.find((day) => day.workOn === today)
  return reported && <p className="notice notice--done">✓ 今天已回報出工 {reported.workers} 人</p>
}

function ExtraPayOpen({ issues }: { issues: ShareCrewIssue[] }) {
  return issues
    .filter((issue) => issue.extraPay === 'open')
    .map((issue) => (
      <p key={issue.id} className="notice notice--warning">
        「{issueLabel(issue.description)}」：{crewIssuePayTexts.open.text}
      </p>
    ))
}

function EntryAhead({ crew, address }: { crew: ShareCrew; address: string }) {
  const days = daysBetween(todayInTaipei(), crew.startsOn)
  return (
    <>
      <p className="crew-ahead">{days === 1 ? '明天進場' : `${days} 天後進場，現在不用做什麼`}</p>
      {days === 1 && <SiteMapLink address={address} tone="main" />}
    </>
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
    <section className="card site-rules" aria-label="工地須知">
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

function WorkRules({ crew, folded }: { crew: ShareCrew; folded: boolean }) {
  const rules = (
    <>
      <SiteRules crew={crew} />
      <DesignerNote note={crew.note} />
    </>
  )
  if (!folded) {
    return rules
  }
  return (
    (crew.siteRules || crew.workHours || crew.note) && (
      <ShareFold icon={<CrewIcon shape="rules" />} id="crew-rules-title" title="工地須知與設計師交代">
        {rules}
      </ShareFold>
    )
  )
}

function finishTone(focus: CrewFocus, started: boolean, lastDay: boolean): FinishTone {
  if (focus === 'finish' && lastDay) {
    return 'main'
  }
  return started ? 'second' : 'quiet'
}

type CrewViewProps = UpdateProps & { crew: ShareCrew; address: string; defectsFirst?: boolean }

function CrewView(props: CrewViewProps) {
  return (
    <CrewSignerProvider token={props.token} crew={props.crew}>
      {props.crew.calledOffAt ? <CalledOffCrew {...props} /> : <CrewViewBody {...props} />}
    </CrewSignerProvider>
  )
}

function CalledOffCrew({ token, crew, onUpdated }: CrewViewProps) {
  return (
    <section className="stack crew-share">
      <section className="crew-hero" aria-label="進場資訊">
        <p className="crew-hero__trade">
          <TradeIcon trade={crew.trade} />
          {crew.trade}
          {crew.crewName && `・${crew.crewName}`}
          <span className="badge badge--warning">不用進場了</span>
        </p>
        <p className="crew-hero__dates crew-hero__dates--off">
          <DayRangeText startsOn={crew.startsOn} endsOn={crew.endsOn} />
        </p>
        <p>
          <strong>設計師取消了這次進場，不用過來。</strong>有問題請直接問設計師。
        </p>
      </section>
      <CrewClaims token={token} crew={crew} onUpdated={onUpdated} />
    </section>
  )
}

function useRevealWhenReported(crew: ShareCrew) {
  const result = useRef<HTMLElement>(null)
  const reported = crew.rework?.doneAt ?? crew.doneAt
  const shown = useRef(reported)
  useEffect(() => {
    if (reported && reported !== shown.current) {
      revealHeading(result.current)
    }
    shown.current = reported
  }, [reported])
  return result
}

const toldDesigner = '✓ 已告訴設計師'
const toldShownMs = 10_000

function useToldDesigner(onUpdated: Updated): { told: string; update: Updated; forget: () => void } {
  const [told, setTold] = useState('')
  useEffect(() => {
    if (!told) {
      return undefined
    }
    const timer = window.setTimeout(() => setTold(''), toldShownMs)
    return () => window.clearTimeout(timer)
  }, [told])
  return {
    told,
    update: (view, words = toldDesigner) => {
      setTold(words)
      onUpdated(view)
    },
    forget: () => setTold(''),
  }
}

type Report = 'finish' | 'issue'

function CrewViewBody({ token, crew, address, defectsFirst = false, onUpdated: showView }: CrewViewProps) {
  const { told, update: onUpdated, forget } = useToldDesigner(showView)
  const [reporting, setReporting] = useState<Report | null>(null)
  const [confirmPlace, setConfirmPlace] = useState<HTMLElement | null>(null)
  const [claiming, setClaiming] = useState(false)
  const closeReport = () => setReporting(null)
  const startReport = (report: Report) => {
    forget()
    setReporting(report)
  }
  const confirm = useShareConfirm(token)
  const [claimOffered, setClaimOffered] = useState(false)
  const photos = useCrewPhotoItems(token, crew.photoItems ?? [])
  const signer = useContext(SignerNameContext)
  const [nameKnown] = useState(signer.initial !== '')
  const today = todayInTaipei()
  const [answeredOrders, setAnsweredOrders] = useState<number[]>([])
  const currentFocus = crewFocus(crew, today)
  const answeredPay = answeredOrders.length > 0
  const focus = answeredPay && currentFocus === 'go' ? 'pay' : currentFocus
  const main = defectsFirst ? 'punch' : focus
  const going = currentFocus === 'go'
  const result = useRevealWhenReported(crew)
  const started = hasStarted(crew, today)
  const tomorrow = daysBetween(today, crew.startsOn) === 1
  const beenThere = crew.doneAt !== null || crew.startsOn < today
  const done = crew.doneAt !== null
  const punchItems = crew.punchItems ?? []
  const offeringClaim = claimOffered && crew.unfinished.length === 0 && claimableOnceDone(crew) > 0
  const afterDone = afterDoneClaim(crew, today)
  const page = { token, crew, onUpdated }
  const blocks: Record<CrewBlock, ReactNode> = {
    holds: <CrewHolds holds={crewHolds(crew, today, focus === 'drawing')} />,
    rescheduleNotice: <RescheduleNotice crew={crew} />,
    signer: <CrewSignerBar />,
    confirm: focus === 'confirm' && (
      <ConfirmForm
        label="可以進場，確認"
        compactName
        hint={crew.reschedule ? '設計師回覆前，原本的日期也可以的話，直接確認即可。' : crew.confirmedByPhone ? '設計師記了您在電話裡說可以。按一下留個紀錄；不行的話，按「無法如期進場」。' : undefined}
        buttonPlace={confirmPlace}
        onConfirm={(name) => inOrder(token, () => confirm(name))}
        onUpdated={onUpdated}
      />
    ),
    reschedule: <CrewReschedule {...page} />,
    drawingUpdates: <CrewDrawingUpdates {...page} main={main === 'drawing'} />,
    contentUpdate: crew.contentUpdate && focus !== 'rework' && <CrewContentUpdate token={token} update={crew.contentUpdate} plans={crew.plans} drawings={crew.drawings} onUpdated={onUpdated} />,
    takeOver: <CrewTakeOver {...page} today={today} main={main === 'takeOver'} />,
    pay: crew.workOrders?.length ? <CrewWorkOrders {...page} main={main === 'pay'} answered={answeredOrders} onAnswered={(id) => setAnsweredOrders((before) => [...before, id])} /> : <CrewPayAck {...page} main={main === 'pay'} />,
    go: going && <EntryAhead crew={crew} address={address} />,
    labor: <CrewLabor {...page} main={main === 'labor'} />,
    laborToday: !done && <LaborToday labor={crew.labor} today={today} />,
    leave: <CrewLeave {...page} main={main === 'leave' || (done && main === 'wait')} behind={done && main !== 'wait'} />,
    finish: reporting === 'finish' && !done ? (
      <OpenedHere>
        <CrewDone {...page} onFinished={() => setClaimOffered(true)} onClose={closeReport} photos={photos} />
      </OpenedHere>
    ) : (
      (focus === 'confirm' || focus === 'arrive') && (
        <button type="button" className="button button--quiet button--block no-print" onClick={() => startReport('finish')}>
          {focus === 'arrive' ? '做完了，回報完工' : '已經做完了？回報完工'}
        </button>
      )
    ),
    issueEntry: reporting === 'issue' && (
      <OpenedHere>
        <IssueForm token={token} onUpdated={onUpdated} onClose={closeReport} />
      </OpenedHere>
    ),
    rework: <CrewRework {...page} />,
    done: done && (
      <>
        {offeringClaim && <ClaimOffer {...page} onDismiss={() => setClaimOffered(false)} />}
        {focus === 'wait' && !offeringClaim && doneWaitText(crew, today) && <p className="crew-ahead">{doneWaitText(crew, today)}</p>}
        <DoneReviewNotice token={token} crew={crew} />
        <CrewDone {...page} />
      </>
    ),
    photos: <CrewPhotoList token={token} photos={photos} done={done} started={started} open={focus === 'photos'} />,
    handoffs: <CrewHandoffs token={token} handoffs={crew.previousHandoffs ?? []} />,
    rules: <WorkRules crew={crew} folded={done && focus !== 'rework'} />,
    standards: <CrewStandards standards={crew.standards ?? []} folded={done && focus !== 'rework'} />,
    drawings: (
      <>
        <OwnDrawings token={token} crew={crew} />
        <SeenDrawings crew={crew} />
      </>
    ),
    cabinets: <CrewCabinets trade={crew.trade} cabinets={crew.cabinets} changed={crew.contentUpdate?.cabinets !== undefined} />,
    lights: <CrewLights lights={crew.lights} changed={crew.contentUpdate?.lights !== undefined} />,
    doors: <CrewDoors doors={crew.doors} changed={crew.contentUpdate?.doors !== undefined} />,
    aircons: <CrewAircons aircons={crew.aircons} changed={crew.contentUpdate?.aircons !== undefined} />,
    outlets: <CrewOutlets outlets={crew.outlets} changed={crew.contentUpdate?.outlets !== undefined} />,
    punch: punchItems.length > 0 && <PunchFixList token={token} items={punchItems} crewName={signer.initial} onUpdated={onUpdated} folded={main !== 'punch'} icon={<CrewIcon shape="punch" />} />,
    selections: <CrewSelections token={token} selections={crew.selections ?? []} />,
    work: <CrewWork trade={crew.trade} work={crew.work} done={done ? { unfinishedKeys: crew.unfinished.map((item) => item.key) } : undefined} />,
    materials: <CrewMaterials materials={crew.materials ?? []} />,
    returned: <ReturnedClaimsNotice claims={crew.claims ?? []} main={main === 'returned'} />,
    extraPay: <ExtraPayOpen issues={crew.issues ?? []} />,
    claimNow: afterDone === 'claimNow' && !offeringClaim && <ClaimNow {...page} main={main === 'claim'} />,
    claimWait: afterDone === 'claimWait' && <ClaimWait text={claimWaitText(crew, today)} />,
    claims: <CrewClaims {...page} filling={claiming} onFilling={setClaiming} />,
    doneReport: <CrewDoneReport {...page} />,
    issues: <CrewIssues {...page} />,
    requests: <CrewRequests {...page} />,
    otherDrawings: <CrewDrawings token={token} crew={crew} />,
    neighbors: <CrewNeighbors crew={crew} />,
    map: beenThere && <SiteMapLink address={address} tone="small" />,
    entryRecord: <EntryRecord crew={crew} />,
    calendar: !done && <AddToCalendarLink href={crewVisitCalendarUrl(token)} label="把進場日期加入行事曆" />,
  }
  const first: CrewBlock[] = defectsFirst ? crewDefectsFirst(nameKnown) : []
  const finish = done || focus === 'confirm' || focus === 'arrive' ? null : finishTone(main, started, crew.endsOn <= today)
  const startClaim = () => {
    forget()
    flushSync(() => {
      setClaimOffered(false)
      setClaiming(true)
    })
    openFold(claimsTitleId)
  }
  const show = (block: CrewBlock) => <Fragment key={block}>{blocks[block]}</Fragment>
  return (
    <section className="stack crew-share" ref={defectsFirst ? undefined : result} tabIndex={-1}>
      {first.map(show)}
      <CrewSummary ref={defectsFirst ? result : undefined} crew={crew} address={address} settled={done || started} navigates={!beenThere && !(going && tomorrow)} />
      {reporting === null && <CrewBar told={told} confirmPlace={setConfirmPlace} onArrive={focus === 'arrive' ? async () => onUpdated(await crewShareApi.arrive(token), '✓ 已告訴設計師你到了') : undefined} finish={finish} onFinish={() => startReport('finish')} onIssue={() => startReport('issue')} onClaim={focus !== 'confirm' && !(afterDone === 'claimNow' && main === 'claim') && offersClaim(crew) ? startClaim : undefined} />}
      {crewLayout(focus, { started, tomorrow, payPending: crewPayAckPending(crew) || answeredPay, going, nameKnown, claim: afterDone, contentChanged: crew.contentUpdate !== undefined, changedAfterDone: crew.contentUpdate?.afterDone, late: pastLastDay(crew, today), leaves: crew.leave !== undefined && !asksEveryDay(crew), takesOver: crew.takeOver !== undefined && crew.startsOn === today }).filter((block) => !first.includes(block)).map(show)}
    </section>
  )
}

export default CrewView
