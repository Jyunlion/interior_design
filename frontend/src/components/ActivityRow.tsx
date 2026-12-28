import { Suspense } from 'react'
import { Link } from 'react-router'
import type { Activity } from '../api/types.ts'
import { activityDetail, activityPath, activityTitle, activityWarns } from '../lib/activityText.ts'
import { formatNearDateTime } from '../lib/format.ts'
import { lazyPage } from '../lib/lazyPage.ts'

const AppointmentReplyActions = lazyPage(() => import('./AppointmentReplyActions.tsx'))
const NextTradeNotify = lazyPage(() => import('./NextTradeNotify.tsx'))

function ActivityRow({ activity, grouped }: { activity: Activity; grouped: boolean }) {
  return (
    <>
      <Link className="group__link" to={activityPath(activity)}>
        <span className="group__main">
          <span className={activityWarns(activity) ? 'group__title text-danger' : 'group__title'}>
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
          <Suspense fallback={null}>
            <AppointmentReplyActions appointment={activity.appointment} onResolved={() => undefined} />
          </Suspense>
        </div>
      )}
      {activity.nextTrade && (
        <div className="activity-next">
          <Suspense fallback={null}>
            <NextTradeNotify key={activity.nextTrade.assignmentId} caseName={activity.caseName} notice={activity.nextTrade} caseId={activity.caseId} />
          </Suspense>
        </div>
      )}
    </>
  )
}

export default ActivityRow
