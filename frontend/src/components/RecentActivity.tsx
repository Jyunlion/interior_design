import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import type { Activity, ActivityKind, Case } from '../api/types.ts'
import { activityActor } from '../lib/activityActor.ts'
import { askedDocumentTab } from '../lib/clientRequests.ts'
import { type ListKind, listPath } from '../lib/clientList.ts'
import { crewClaimsAnchor } from '../lib/crewClaims.ts'
import { crewIssuesPath } from '../lib/crewIssues.ts'
import { crewRequestsAnchor } from '../lib/crewRequests.ts'
import { formatNearDateTime } from '../lib/format.ts'
import { itemSizesPath } from '../lib/itemSizes.ts'
import { groupActivities, withoutListed, type ActivityGroup } from '../lib/recentActivity.ts'
import { standInPath } from '../lib/standInPath.ts'
import { caseTodosAnchor } from '../lib/todos.ts'
import AppointmentReplyActions from './AppointmentReplyActions.tsx'
import HomeFold from './HomeFold.tsx'
import NextTradeNotify from './NextTradeNotify.tsx'

const verbs: Record<ActivityKind, string> = {
  quote_confirmed: '確認了',
  change_order_approved: '同意了變更單',
  change_order_rejected: '退回了變更單',
  case_accepted: '簽認了',
  selections_confirmed: '確認了',
  selections_rejected: '都不喜歡',
  selections_kept: '看過換款，維持原本的',
  repair_reported: '回報了',
  defect_reported: '圈了',
  meeting_confirmed: '確認了',
  crew_done: '回報',
  crew_leftover_done: '回報',
  crew_reschedule: '要求',
  client_request: '提出',
  transfer_reported: '回報已匯款',
  crew_statement_reply: '',
  punch_fix_reported: '回報',
  crew_request: '要',
  crew_issue: '回報',
  appointment_ok: '回覆可以到',
  appointment_reschedule: '想把',
  crew_claim: '請款',
  intake_submitted: '',
  client_todo_done: '完成了',
  crew_pay_ack: '同意',
  crew_labor_day: '回報',
  handover_signed: '簽收了',
  crew_insurance: '填了',
  crew_rework_done: '回報',
  proposal_replied: '回覆了提案',
  design_agreement_signed: '簽了',
  construction_contract_signed: '簽了',
  selection_taken_back: '收回了',
  needs_confirmed: '確認了',
  outlets_confirmed: '確認了',
  cabinets_confirmed: '確認了',
  lights_confirmed: '確認了',
  needs_change_asked: '請你修改需求清單',
  outlets_change_asked: '請你修改開關插座表',
  cabinets_change_asked: '請你修改櫃體表',
  lights_change_asked: '請你修改燈具表',
  proposal_change_asked: '請你修改提案',
  item_sizes_filled: '填了',
  crew_claim_withdrawn: '撤回請款',
  visit_answered: '回覆',
  selection_opinions: '說了',
  proposal_opinions: '說了',
}

const tabs: Record<ActivityKind, string> = {
  quote_confirmed: 'quotes',
  change_order_approved: 'changes',
  change_order_rejected: 'changes',
  case_accepted: 'punch',
  selections_confirmed: 'selections',
  selections_rejected: 'selections',
  selections_kept: 'selections',
  repair_reported: 'punch',
  defect_reported: 'punch',
  meeting_confirmed: 'meetings',
  crew_done: 'schedule',
  crew_leftover_done: 'schedule',
  crew_reschedule: 'schedule',
  client_request: 'changes',
  transfer_reported: 'payments',
  crew_statement_reply: '',
  punch_fix_reported: 'punch',
  crew_request: '',
  crew_issue: 'schedule',
  appointment_ok: 'schedule',
  appointment_reschedule: 'schedule',
  crew_claim: '',
  intake_submitted: '',
  client_todo_done: '',
  crew_pay_ack: 'schedule',
  crew_labor_day: 'schedule',
  handover_signed: 'punch',
  crew_insurance: '',
  crew_rework_done: 'schedule',
  proposal_replied: 'proposals',
  design_agreement_signed: 'design-agreement',
  construction_contract_signed: 'quotes',
  selection_taken_back: 'selections',
  needs_confirmed: '',
  outlets_confirmed: '',
  cabinets_confirmed: '',
  lights_confirmed: '',
  needs_change_asked: '',
  outlets_change_asked: '',
  cabinets_change_asked: '',
  lights_change_asked: '',
  proposal_change_asked: 'proposals',
  item_sizes_filled: '',
  crew_claim_withdrawn: '',
  visit_answered: 'schedule',
  selection_opinions: 'selections',
  proposal_opinions: 'proposals',
}

const caseSectionOf: Partial<Record<ActivityKind, string>> = {
  crew_request: crewRequestsAnchor,
  crew_claim: crewClaimsAnchor,
  crew_claim_withdrawn: crewClaimsAnchor,
  client_todo_done: caseTodosAnchor,
}

const listOf: Partial<Record<ActivityKind, ListKind>> = {
  needs_confirmed: 'needs',
  outlets_confirmed: 'outlets',
  cabinets_confirmed: 'cabinets',
  lights_confirmed: 'lights',
  needs_change_asked: 'needs',
  outlets_change_asked: 'outlets',
  cabinets_change_asked: 'cabinets',
  lights_change_asked: 'lights',
}

function activityPath(activity: Activity): string {
  if (activity.kind === 'crew_statement_reply' || activity.kind === 'crew_insurance') {
    return `/crews/${activity.crewContactId}`
  }
  if (activity.kind === 'intake_submitted') {
    return `/intakes?open=${activity.intakeId}`
  }
  if (activity.kind === 'visit_answered') {
    return standInPath(activity.assignmentId ?? 0)
  }
  const list = listOf[activity.kind]
  if (list) {
    return listPath(list, activity.caseId)
  }
  if (activity.kind === 'item_sizes_filled') {
    return itemSizesPath(activity.caseId)
  }
  if (activity.kind === 'crew_issue') {
    return crewIssuesPath(activity.caseId)
  }
  const section = caseSectionOf[activity.kind]
  if (section) {
    return `/cases/${activity.caseId}#${section}`
  }
  const tab = (activity.kind === 'client_request' && askedDocumentTab(activity.title)) || tabs[activity.kind]
  return `/cases/${activity.caseId}?tab=${tab}`
}

function activityTitle(activity: Activity): string {
  return [activityActor(activity), verbs[activity.kind], activity.title].filter(Boolean).join(' ')
}

function isWarning(activity: Activity): boolean {
  return (
    activity.kind === 'change_order_rejected' ||
    activity.kind.endsWith('_change_asked') ||
    activity.kind === 'selections_rejected' ||
    activity.kind === 'selection_taken_back' ||
    activity.kind === 'crew_reschedule' ||
    (activity.kind === 'crew_issue' && activity.detail.startsWith('停下來等你回覆')) ||
    activity.kind === 'appointment_reschedule' ||
    (activity.kind === 'crew_statement_reply' && activity.title !== '對帳無誤')
  )
}

function detailLabel(kind: ActivityKind): string {
  switch (kind) {
    case 'crew_done':
    case 'crew_leftover_done':
    case 'crew_rework_done':
    case 'punch_fix_reported':
    case 'client_request':
      return '說明'
    case 'transfer_reported':
    case 'crew_insurance':
    case 'crew_labor_day':
    case 'visit_answered':
      return '備註'
    case 'appointment_ok':
    case 'appointment_reschedule':
    case 'client_todo_done':
    case 'proposal_replied':
    case 'selections_confirmed':
    case 'selections_rejected':
    case 'selections_kept':
    case 'selection_taken_back':
    case 'needs_change_asked':
    case 'outlets_change_asked':
    case 'cabinets_change_asked':
    case 'lights_change_asked':
    case 'proposal_change_asked':
      return '留言'
    default:
      return '原因'
  }
}

function activityDetail(activity: Activity): string {
  return activity.kind === 'crew_issue' || activity.kind === 'crew_request' || activity.kind === 'crew_claim' || activity.kind === 'crew_claim_withdrawn' ? activity.detail : `${detailLabel(activity.kind)}：${activity.detail}`
}

const shownGroups = 5

function ActivityRow({ activity, grouped }: { activity: Activity; grouped: boolean }) {
  return (
    <>
      <Link className="group__link" to={activityPath(activity)}>
        <span className="group__main">
          <span className={isWarning(activity) ? 'group__title text-danger' : 'group__title'}>
            {activityTitle(activity)}
          </span>
          {activity.detail && <span className="muted">{activityDetail(activity)}</span>}
          {activity.photoCount ? <span className="muted">附 {activity.photoCount} 張照片</span> : null}
          <span className="muted">{[grouped ? '' : activity.caseName, formatNearDateTime(activity.at)].filter(Boolean).join('・')}</span>
        </span>
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </Link>
      {activity.kind === 'appointment_reschedule' && activity.appointment && (
        <div className="activity-next">
          <AppointmentReplyActions appointment={activity.appointment} onResolved={() => undefined} />
        </div>
      )}
      {activity.nextTrade && (
        <div className="activity-next">
          <NextTradeNotify key={activity.nextTrade.assignmentId} caseName={activity.caseName} notice={activity.nextTrade} caseId={activity.caseId} />
        </div>
      )}
    </>
  )
}

function ActivityGroupItem({ group }: { group: ActivityGroup }) {
  const [open, setOpen] = useState(false)
  const { activities, caseName } = group
  if (activities.length === 1) {
    return (
      <li>
        <ActivityRow activity={activities[0]} grouped={false} />
      </li>
    )
  }
  return (
    <li>
      <button type="button" className="list__button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="group__main">
          <span className="group__title">
            {caseName} <span className="muted">{activities.length} 則</span>
          </span>
          {!open && <span className={`activity-latest ${isWarning(activities[0]) ? 'text-danger' : 'muted'}`}>{activityTitle(activities[0])}</span>}
        </span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <ul className="activity-case__rows" aria-label={caseName}>
          {activities.map((activity, index) => (
            <li key={`${activity.kind}-${activity.at}-${index}`}>
              <ActivityRow activity={activity} grouped />
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

type Props = { cases?: Case[]; waitingIntakes?: number[] }

const none: never[] = []

function RecentActivity({ cases = none, waitingIntakes = none }: Props) {
  const [activities, setActivities] = useState<Activity[]>([])

  useEffect(() => {
    api
      .listActivity()
      .then(setActivities)
      .catch(() => setActivities([]))
  }, [])

  const unlisted = withoutListed(activities, cases, waitingIntakes)
  if (unlisted.length === 0) {
    return null
  }
  const [latest] = unlisted
  return (
    <HomeFold label="業主與師傅最近的回覆" title="最近的回覆" meta="14 天內" line={`最新：${[latest.caseName, activityTitle(latest)].filter(Boolean).join('・')}`}>
      <ul className="group">
        {groupActivities(unlisted)
          .slice(0, shownGroups)
          .map((group) => (
            <ActivityGroupItem key={group.key} group={group} />
          ))}
      </ul>
    </HomeFold>
  )
}

export default RecentActivity
