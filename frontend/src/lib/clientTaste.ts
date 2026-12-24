import { firstMeetingApi } from '../api/firstMeeting.ts'
import { inspirationsApi } from '../api/inspirations.ts'
import { keptPhotosApi } from '../api/keptPhotos.ts'
import type { CaseInspirationPhoto, FirstMeeting, Inspiration } from '../api/types.ts'
import { clientStyles, clientStylesSource, clientStylesText, photoMarks } from './inspirationPicks.ts'
import { styleOptions } from './intakeLifestyle.ts'

export type ClientTaste = { photos: Inspiration[]; used: CaseInspirationPhoto[]; meeting: FirstMeeting }

export async function loadClientTaste(caseId: number): Promise<ClientTaste> {
  const [{ photos }, used, meeting] = await Promise.all([inspirationsApi.list(), keptPhotosApi.listOfCase(caseId), firstMeetingApi.get(caseId)])
  return { photos, used, meeting }
}

export type LikedPhotos = { ready: Inspiration[]; withoutConsent: number }

export function likedPhotos({ photos, used, meeting }: ClientTaste, placed: number[]): LikedPhotos {
  const marks = photoMarks(used, [], meeting.photos)
  const inProposal = used.filter(({ photoId }) => placed.includes(photoId)).map(({ inspirationId }) => inspirationId)
  const liked = photos.filter(({ id }) => marks.get(id) === 'liked' && !inProposal.includes(id))
  const ready = liked.filter(({ withoutConsent }) => !withoutConsent)
  return { ready, withoutConsent: liked.length - ready.length }
}

export type StyleConclusion = { text: string; source: string }

export function styleConclusion(meeting: FirstMeeting): StyleConclusion | null {
  const text = clientStylesText(clientStyles(meeting))
  return text ? { text, source: clientStylesSource(meeting) } : null
}

const styleLabel = new RegExp(`^不?喜歡的風格：(?:${styleOptions.map(({ label }) => label).join('|')}|、)+$`)

export function notesWithoutStyles(notes: string): string {
  return notes
    .split('\n')
    .filter((line) => !styleLabel.test(line.trim()))
    .join('\n')
    .trim()
}
