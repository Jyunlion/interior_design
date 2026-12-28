import { portfolioAgreementInput, portfolioOrderInput, portfolioSendInput, portfolioWorkCreateInput, portfolioWorkInput } from './portfolioInputs.ts'
import type { Portfolio, PortfolioAgreementInput, PortfolioLink, PortfolioSendInput, PortfolioSource, PortfolioWork, PortfolioWorkInput } from './types.ts'
import { request } from './request.ts'

export const portfolioApi = {
  get: () => request<Portfolio>('GET', '/portfolio'),
  work: (id: number) => request<PortfolioWork>('GET', `/portfolio/works/${id}`),
  source: (caseId: number) => request<PortfolioSource>('GET', `/cases/${caseId}/portfolio-source`),
  create: (caseId: number, input: PortfolioWorkInput) => request<PortfolioWork>('POST', '/portfolio/works', portfolioWorkCreateInput({ ...input, caseId })),
  update: (id: number, input: PortfolioWorkInput) => request<PortfolioWork>('PUT', `/portfolio/works/${id}`, portfolioWorkInput(input)),
  remove: (id: number) => request<void>('DELETE', `/portfolio/works/${id}`),
  publish: (id: number, agreement: PortfolioAgreementInput) => request<PortfolioWork>('POST', `/portfolio/works/${id}/publish`, portfolioAgreementInput(agreement)),
  unpublish: (id: number) => request<PortfolioWork>('DELETE', `/portfolio/works/${id}/publish`),
  withdrawConsent: (id: number) => request<PortfolioWork>('DELETE', `/portfolio/works/${id}/consent`),
  order: (workIds: number[]) => request<PortfolioWork[]>('PUT', '/portfolio/order', portfolioOrderInput({ workIds })),
  uploadPhoto: (file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', '/portfolio/photos', form)
  },
  link: () => request<PortfolioLink>('POST', '/portfolio/link'),
  resetLink: () => request<PortfolioLink>('POST', '/portfolio/link/reset'),
  disableLink: () => request<void>('DELETE', '/portfolio/link'),
  send: (input: PortfolioSendInput) => request<PortfolioLink>('POST', '/portfolio/sends', portfolioSendInput(input)),
  disableSend: (id: number) => request<void>('DELETE', `/portfolio/sends/${id}`),
}

export function portfolioPhotoUrl(id: number): string {
  return `/api/portfolio/photos/${id}`
}

export function sharePortfolioPhotoUrl(token: string, id: number): string {
  return `/api/share/${encodeURIComponent(token)}/portfolio-photos/${id}`
}
