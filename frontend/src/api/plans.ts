import { planPinChangeInput, planPinInput } from './inputs.ts'
import type { DrawingPlan, EarlierPins, PlanPinChangeInput, PlanPinInput, PlanSpots } from './types.ts'
import { shareProgressDocumentUrl } from './shareUrls.ts'
import { documentFileUrl, thumbUrl } from './fileUrls.ts'
import { request } from './request.ts'

const imageQuery = (image: string) => `?size=plan&v=${encodeURIComponent(image)}`

export const planImageUrl = (documentId: number, image: string) => documentFileUrl(documentId) + imageQuery(image)

export const sharedPlanImageUrl = (token: string, documentId: number, image: string) => shareProgressDocumentUrl(token, documentId) + imageQuery(image)

type PictureOptions = { pages?: number; onlyMissing?: boolean }

function planImageForm(image: Blob, page: number, { pages = 0, onlyMissing = false }: PictureOptions): FormData {
  const form = new FormData()
  form.append('file', image, 'plan.jpg')
  form.append('page', String(page))
  form.append('pages', String(pages))
  form.append('onlyMissing', String(onlyMissing))
  return form
}

let finishing: Promise<unknown> = Promise.resolve()

export const pinsFinished = () => finishing

export const thumbOf = (url: string, preview: string) => `${thumbUrl(url)}&v=${encodeURIComponent(preview)}`

export const plansApi = {
  spots: (caseId: number) => request<PlanSpots>('GET', `/cases/${caseId}/plan-spots`),
  plan: (caseId: number, groupId: number) => request<DrawingPlan>('GET', `/cases/${caseId}/drawings/${groupId}/plan`),
  earlierPins: (documentId: number) => request<EarlierPins>('GET', `/documents/${documentId}/earlier-pins`),
  saveImage: (documentId: number, image: Blob, page: number, options: PictureOptions = {}) => request<DrawingPlan>('PUT', `/documents/${documentId}/plan-image`, planImageForm(image, page, options)),
  add: (documentId: number, input: PlanPinInput) => request<DrawingPlan>('POST', `/documents/${documentId}/pins`, planPinInput(input)),
  change: (pinId: number, input: PlanPinChangeInput) => request<DrawingPlan>('PUT', `/plan-pins/${pinId}`, planPinChangeInput(input)),
  remove: (pinId: number) => request<DrawingPlan>('DELETE', `/plan-pins/${pinId}`),
  markChecked: (documentId: number) => request<DrawingPlan>('POST', `/documents/${documentId}/pins-checked`),
  finish: (documentId: number) => {
    finishing = request<undefined>('POST', `/documents/${documentId}/pins-finished`).catch(() => undefined)
  },
}
