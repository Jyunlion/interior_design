import { useState } from 'react'
import type { Activity } from '../api/types.ts'
import { activityTitle, activityWarns } from '../lib/activityText.ts'
import { groupActivities, type ActivityGroup } from '../lib/recentActivity.ts'
import ActivityRow from './ActivityRow.tsx'
import HomeFold from './HomeFold.tsx'

const shownGroups = 5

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
          {!open && <span className={`activity-latest ${activityWarns(activities[0]) ? 'text-danger' : 'muted'}`}>{activityTitle(activities[0])}</span>}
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

function RecentActivity({ activities }: { activities: Activity[] }) {
  if (activities.length === 0) {
    return null
  }
  const [latest] = activities
  return (
    <HomeFold label="業主與師傅最近的回覆" title="最近的回覆" meta="14 天內" line={`最新：${[latest.caseName, activityTitle(latest)].filter(Boolean).join('・')}`}>
      <ul className="group">
        {groupActivities(activities)
          .slice(0, shownGroups)
          .map((group) => (
            <ActivityGroupItem key={group.key} group={group} />
          ))}
      </ul>
    </HomeFold>
  )
}

export default RecentActivity
