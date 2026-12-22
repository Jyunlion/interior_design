import type { Activity } from '../api/types.ts'

export type ActivityGroup = { key: string; caseName: string; activities: Activity[] }

function groupKey(activity: Activity, index: number): string {
  return activity.caseId > 0 ? `case-${activity.caseId}` : `${activity.kind}-${index}`
}

export function groupActivities(activities: Activity[]): ActivityGroup[] {
  const newestFirst = [...activities].sort((a, b) => b.at.localeCompare(a.at))
  const groups = new Map<string, ActivityGroup>()
  newestFirst.forEach((activity, index) => {
    const key = groupKey(activity, index)
    const group = groups.get(key) ?? { key, caseName: activity.caseName, activities: [] }
    group.activities.push(activity)
    groups.set(key, group)
  })
  return [...groups.values()]
}
