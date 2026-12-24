import { only } from './inputs.ts'
import type { PortfolioAgreementInput, PortfolioItemInput, PortfolioOrderInput, PortfolioPhotoRef, PortfolioSendInput, PortfolioWorkCreateInput, PortfolioWorkInput } from './types.ts'

const portfolioPhotoRef = only<PortfolioPhotoRef>({ id: true, casePhotoId: true, inspirationId: true })
const portfolioItemFields = only<PortfolioItemInput>({ photo: true, before: true, space: true, cover: true })
const portfolioItemInput = (input: PortfolioItemInput) => portfolioItemFields({ ...input, photo: portfolioPhotoRef(input.photo), before: input.before && portfolioPhotoRef(input.before) })
const portfolioWorkFields = only<PortfolioWorkInput>({ title: true, styles: true, areaPing: true, district: true, story: true, items: true })
export const portfolioWorkInput = (input: PortfolioWorkInput) => portfolioWorkFields({ ...input, items: input.items.map(portfolioItemInput) })
const portfolioWorkCreateFields = only<PortfolioWorkCreateInput>({ caseId: true, title: true, styles: true, areaPing: true, district: true, story: true, items: true })
export const portfolioWorkCreateInput = (input: PortfolioWorkCreateInput) => portfolioWorkCreateFields({ ...input, items: input.items.map(portfolioItemInput) })
export const portfolioAgreementInput = only<PortfolioAgreementInput>({ agreedBy: true, agreedOn: true, agreedHow: true })
export const portfolioOrderInput = only<PortfolioOrderInput>({ workIds: true })
export const portfolioSendInput = only<PortfolioSendInput>({ intakeId: true, label: true, workIds: true })
