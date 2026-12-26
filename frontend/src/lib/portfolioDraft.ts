import { inspirationPhotoUrl } from '../api/inspirations.ts'
import { portfolioPhotoUrl } from '../api/portfolio.ts'
import type { PortfolioAgreementInput, PortfolioPhotoRef, PortfolioSource, PortfolioWork, PortfolioWorkInput, SharedPortfolioWork } from '../api/types.ts'
import { parseAreaPing } from './clientIntakes.ts'
import { photoUrl } from '../api/fileUrls.ts'

export const maxWorkPhotos = 30
export const maxWorkStyles = 3
export const maxWorkTitle = 30
export const maxWorkStory = 300

export type DraftPhoto = { photo: PortfolioPhotoRef; before: PortfolioPhotoRef | null; space: string; casePhotoIds: number[]; inspirationId: number; isBefore: boolean }

export type WorkDraft = { title: string; styles: string[]; areaPing: string; district: string; story: string; photos: DraftPhoto[]; cover: string }

const noPhoto: PortfolioPhotoRef = { id: 0, casePhotoId: 0, inspirationId: 0 }

export const fromCase = (casePhotoId: number): PortfolioPhotoRef => ({ ...noPhoto, casePhotoId })
export const fromLibrary = (inspirationId: number): PortfolioPhotoRef => ({ ...noPhoto, inspirationId })
export const ownPhoto = (id: number): PortfolioPhotoRef => ({ ...noPhoto, id })

export const emptyWork: WorkDraft = { title: '', styles: [], areaPing: '', district: '', story: '', photos: [], cover: '' }

export function draftPhoto(photo: PortfolioPhotoRef, given: Partial<DraftPhoto> = {}): DraftPhoto {
  return { photo, before: null, space: '', casePhotoIds: photo.casePhotoId ? [photo.casePhotoId] : [], inspirationId: photo.inspirationId, isBefore: false, ...given }
}

export function photoKey({ photo: { id, casePhotoId, inspirationId } }: Pick<DraftPhoto, 'photo'>): string {
  return `${id}-${casePhotoId}-${inspirationId}`
}

export function refUrl({ id, casePhotoId, inspirationId }: PortfolioPhotoRef): string {
  if (casePhotoId) {
    return photoUrl(casePhotoId)
  }
  return inspirationId ? inspirationPhotoUrl(inspirationId) : portfolioPhotoUrl(id)
}

const areaText = (areaPing: number) => (areaPing > 0 ? String(areaPing) : '')

export function draftFromCase({ areaPing, district, suggested }: PortfolioSource): WorkDraft {
  const photos = suggested.map(({ casePhotoId, beforeCasePhotoId, space }) =>
    draftPhoto(fromCase(casePhotoId), beforeCasePhotoId ? { before: fromCase(beforeCasePhotoId), space, casePhotoIds: [casePhotoId, beforeCasePhotoId] } : { space }),
  )
  return { ...emptyWork, areaPing: areaText(areaPing), district, photos, cover: photos.length > 0 ? photoKey(photos[0]) : '' }
}

export function draftFromWork(work: PortfolioWork): WorkDraft {
  const photos = work.items.map(({ photoId, beforePhotoId, space, casePhotoId, beforeCasePhotoId, inspirationId = 0, isBefore = false }) =>
    draftPhoto(ownPhoto(photoId), { before: beforePhotoId ? ownPhoto(beforePhotoId) : null, space, casePhotoIds: [casePhotoId, beforeCasePhotoId].filter((id) => id !== undefined), inspirationId, isBefore }),
  )
  return { title: work.title, styles: work.styles, areaPing: areaText(work.areaPing), district: work.district, story: work.story, photos, cover: photoKey({ photo: ownPhoto(work.coverPhotoId) }) }
}

export function coverOf({ photos, cover }: WorkDraft): DraftPhoto | undefined {
  const finished = photos.filter(({ isBefore }) => !isBefore)
  return finished.find((photo) => photoKey(photo) === cover) ?? finished[0]
}

export function withPair(photos: DraftPhoto[], before: DraftPhoto, after: DraftPhoto): DraftPhoto[] {
  const paired = { ...after, before: before.photo, space: after.space || before.space, casePhotoIds: [...after.casePhotoIds, ...before.casePhotoIds] }
  return photos.filter((photo) => photo !== before).map((photo) => (photo === after ? paired : photo))
}

export function withoutPair(photos: DraftPhoto[], pair: DraftPhoto): DraftPhoto[] {
  const { before } = pair
  if (!before) {
    return photos
  }
  const [afterCaseId, beforeCaseId] = pair.casePhotoIds
  const after = { ...pair, before: null, casePhotoIds: afterCaseId ? [afterCaseId] : [] }
  const earlier = draftPhoto(before, { space: pair.space, casePhotoIds: beforeCaseId ? [beforeCaseId] : [], isBefore: true })
  return photos.flatMap((photo) => (photo === pair ? [after, earlier] : [photo]))
}

export function pairChoices(photos: DraftPhoto[], { isBefore, before, space }: DraftPhoto): DraftPhoto[] {
  const free = before ? [] : photos.filter((other) => !other.before && other.isBefore !== isBefore)
  const near = (other: DraftPhoto) => space !== '' && other.space === space
  return [...free.filter(near), ...free.filter((other) => !near(other))]
}

export function countPhotos(photos: DraftPhoto[]): number {
  return photos.reduce((count, { before }) => count + (before ? 2 : 1), 0)
}

export function workInput(draft: WorkDraft, agreementDraft: PortfolioAgreementInput | null = null): PortfolioWorkInput {
  const cover = coverOf(draft)
  return {
    title: draft.title.trim(),
    styles: draft.styles,
    areaPing: parseAreaPing(draft.areaPing) ?? 0,
    district: draft.district.trim(),
    story: draft.story.trim(),
    items: draft.photos.map((photo) => ({ photo: photo.photo, before: photo.before, space: photo.space.trim(), cover: photo === cover, isBefore: photo.isBefore })),
    agreementDraft,
  }
}

export function draftProblem(draft: WorkDraft): string {
  if (draft.photos.length === 0) {
    return '請至少放一張照片'
  }
  if (!coverOf(draft)) {
    return '請至少放一張完工照'
  }
  if (countPhotos(draft.photos) > maxWorkPhotos) {
    return `最多 ${maxWorkPhotos} 張照片，請拿掉 ${countPhotos(draft.photos) - maxWorkPhotos} 張`
  }
  if (draft.title.trim() === '') {
    return '請先寫作品名稱'
  }
  return parseAreaPing(draft.areaPing) === null ? '坪數請填數字，例如 28' : ''
}

export function titleIdea({ areaPing, district }: Pick<WorkDraft, 'areaPing' | 'district'>): string {
  const area = parseAreaPing(areaPing)
  const town = district.replace(/^\p{Script=Han}{2,3}[市縣](?=\p{Script=Han})/u, '')
  return [town, area ? `${area} 坪` : ''].filter(Boolean).join(' ')
}

export function moved(photos: DraftPhoto[], from: number, by: -1 | 1): DraftPhoto[] {
  const to = from + by
  if (to < 0 || to >= photos.length) {
    return photos
  }
  return photos.toSpliced(from, 1).toSpliced(to, 0, photos[from])
}

export function previewOf(draft: WorkDraft): { work: SharedPortfolioWork; photoSrc: (id: number) => string } {
  const urls: string[] = ['']
  const numbered = (ref: PortfolioPhotoRef) => urls.push(refUrl(ref)) - 1
  const cover = coverOf(draft)
  let coverPhotoId = 0
  const items = draft.photos.map((photo) => {
    const photoId = numbered(photo.photo)
    if (photo === cover) {
      coverPhotoId = photoId
    }
    return { photoId, beforePhotoId: photo.before ? numbered(photo.before) : undefined, space: photo.space.trim(), isBefore: photo.isBefore }
  })
  const { title, styles, areaPing, district, story } = workInput(draft)
  return { work: { id: 0, title, styles, areaPing, district, story, coverPhotoId, items }, photoSrc: (id) => urls[id] }
}
