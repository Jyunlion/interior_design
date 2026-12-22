import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import type { Activity, ActivityKind } from '../api/types.ts'
import { activityActor } from '../lib/activityActor.ts'
import { askedDocumentTab } from '../lib/clientRequests.ts'
import { crewIssuesPath } from '../lib/crewIssues.ts'
import { formatDateTime } from '../lib/format.ts'
import AppointmentReplyActions from './AppointmentReplyActions.tsx'
import NextTradeNotify from './NextTradeNotify.tsx'

const verbs: Record<ActivityKind, string> = {
  quote_confirmed: '確認了',
  change_order_approved: '同意了變更單',
  change_order_rejected: '退回了變更單',
  case_accepted: '簽認了',
  selections_confirmed: '確認了',
  selections_rejected: '都不喜歡',
  repair_reported: '回報了',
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
}

const tabs: Record<ActivityKind, string> = {
  quote_confirmed: 'quotes',
  change_order_approved: 'changes',
  change_order_rejected: 'changes',
  case_accepted: 'punch',
  selections_confirmed: 'selections',
  selections_rejected: 'selections',
  repair_reported: 'punch',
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
}

function activityPath(activity: Activity): string {
  if (activity.kind === 'crew_statement_reply' || activity.kind === 'crew_insurance') {
    return `/crews/${activity.crewContactId}`
  }
  if (activity.kind === 'intake_submitted') {
    return `/intakes?open=${activity.intakeId}`
  }
  if (activity.kind === 'crew_issue') {
    return crewIssuesPath(activity.caseId)
  }
  if (activity.kind === 'crew_request' || activity.kind === 'crew_claim' || activity.kind === 'client_todo_done') {
    return `/cases/${activity.caseId}`
  }
  const tab = (activity.kind === 'client_request' && askedDocumentTab(activity.title)) || tabs[activity.kind]
  return `/cases/${activity.caseId}?tab=${tab}`
}

function isWarning(activity: Activity): boolean {
  return (
    activity.kind === 'change_order_rejected' ||
    activity.kind === 'selections_rejected' ||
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
      return '備註'
    case 'appointment_ok':
    case 'appointment_reschedule':
    case 'client_todo_done':
    case 'proposal_replied':
    case 'selections_confirmed':
    case 'selections_rejected':
      return '留言'
    default:
      return '原因'
  }
}

function activityDetail(activity: Activity): string {
  return activity.kind === 'crew_issue' || activity.kind === 'crew_request' || activity.kind === 'crew_claim' ? activity.detail : `${detailLabel(activity.kind)}：${activity.detail}`
}

const shownCount = 5

function RecentActivity() {
  const [activities, setActivities] = useState<Activity[]>([])

  useEffect(() => {
    api
      .listActivity()
      .then(setActivities)
      .catch(() => setActivities([]))
  }, [])

  if (activities.length === 0) {
    return null
  }
  return (
    <section className="stack" aria-label="業主與師傅最近的回覆">
      <h2 className="section-title">
        業主與師傅最近的回覆 <span className="muted">14 天內</span>
      </h2>
      <ul className="group">
        {activities.slice(0, shownCount).map((activity) => (
          <li key={`${activity.kind}-${activity.caseId}-${activity.at}`}>
            <Link className="group__link" to={activityPath(activity)}>
              <span className="group__main">
                <span className={isWarning(activity) ? 'group__title text-danger' : 'group__title'}>
                  {[activityActor(activity), verbs[activity.kind], activity.title].filter(Boolean).join(' ')}
                </span>
                {activity.detail && <span className="muted">{activityDetail(activity)}</span>}
                {activity.photoCount ? <span className="muted">附 {activity.photoCount} 張照片</span> : null}
                <span className="muted">
                  {activity.caseName}・{formatDateTime(activity.at)}
                </span>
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
                <NextTradeNotify caseName={activity.caseName} notice={activity.nextTrade} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default RecentActivity
