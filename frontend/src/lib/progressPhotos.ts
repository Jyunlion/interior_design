import type { ClientPhoto, ShareDesignStep, SiteLog, WeeklyReport, WeeklyReportPhoto } from '../api/types.ts'
import { clientStepDate, currentStepIndex } from './designSchedule.ts'
import type { SpreadPhoto } from './proposalSpread.ts'
import { formatDay } from './dateText.ts'

const stripLength = 10

export type SitePhoto = { id: number; day: string; caption?: string }

function photosOf(logs: SiteLog[]): SitePhoto[] {
  return logs.flatMap((log) => log.photoIds.map((id) => ({ id, day: log.logDate, caption: log.captions?.[id] })))
}

export function latestSitePhotos(logs: SiteLog[], shownAbove: ReadonlySet<number> = new Set()): SitePhoto[] {
  return photosOf(logs.filter((log) => !log.concealedWork && !log.stopReason))
    .filter(({ id }) => !shownAbove.has(id))
    .slice(0, stripLength)
}

export function clientPhotoCaption({ source, label, caption }: ClientPhoto): string {
  if (caption) {
    return caption
  }
  switch (source) {
    case 'scheme':
      return label ? `您選的「${label}」` : '您選的設計'
    case 'finished':
      return `完工後的${label}`
    case 'drawing':
      return label
    case 'site':
      return `${formatDay(label)}的工地`
    default:
      return ''
  }
}

function viewable(photoId: number, place: string): SpreadPhoto {
  return { item: { id: photoId, photoId, title: '', spec: '', reaction: '' }, label: `${place}的照片`, title: '', spec: '', place }
}

function storyPhotos({ photoId, takenOn, beforePhotoId, beforeTakenOn = '', caption = '' }: WeeklyReportPhoto): (SitePhoto & { caption: string })[] {
  return [...(beforePhotoId ? [{ id: beforePhotoId, day: beforeTakenOn, caption }] : []), { id: photoId, day: takenOn, caption }]
}

export function progressPhotos(home: ClientPhoto | undefined, logs: SiteLog[], stories: WeeklyReport[] = []): SpreadPhoto[] {
  const told = stories.flatMap((story) => story.photos.flatMap(storyPhotos)).filter(({ id }, index, all) => id !== home?.id && all.findIndex((other) => other.id === id) === index)
  const site = photosOf(logs).filter(({ id }) => id !== home?.id && !told.some((other) => other.id === id))
  return [...(home ? [viewable(home.id, clientPhotoCaption(home) || '您的新家')] : []), ...told.map(({ id, day, caption }) => viewable(id, [formatDay(day), caption].filter(Boolean).join(' '))), ...site.map(({ id, day, caption }) => viewable(id, [`${formatDay(day)}工地`, caption].filter(Boolean).join(' ')))]
}

export function designLines(steps: ShareDesignStep[], today: string): { now: string; next: string } | null {
  if (steps.length === 0) {
    return null
  }
  const current = currentStepIndex(steps)
  if (current < 0) {
    return { now: '設計都完成了', next: '接著準備開工' }
  }
  const following = steps.slice(current + 1).find((step) => !step.done)
  return { now: `目前：${steps[current].name}`, next: following ? `接著：${following.name}，${clientStepDate(following, today)}` : '' }
}
