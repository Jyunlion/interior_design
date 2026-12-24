import { only } from './inputs.ts'
import type { PortfolioAgreementInput, PortfolioItemInput, PortfolioOrderInput, PortfolioPhotoRef, PortfolioSendInput, PortfolioWorkCreateInput, PortfolioWorkInput } from './types.ts'

const portfolioPhotoRef = only<PortfolioPhotoRef>({ id: true, casePhotoId: true, inspirationId: true })
const portfolioItemFields = only<PortfolioItemInput>({ photo: true, before: true, space: true, cover: true, isBefore: true })
const portfolioItemInput = (input: PortfolioItemInput) => portfolioItemFields({ ...input, photo: portfolioPhotoRef(input.photo), before: input.before && portfolioPhotoRef(input.before) })
export const portfolioAgreementInput = only<PortfolioAgreementInput>({ agreedBy: true, agreedOn: true, agreedHow: true })
const portfolioWorkParts = ({ items, agreementDraft }: PortfolioWorkInput) => ({ items: items.map(portfolioItemInput), agreementDraft: agreementDraft && portfolioAgreementInput(agreementDraft) })
const portfolioWorkFields = only<PortfolioWorkInput>({ title: true, styles: true, areaPing: true, district: true, story: true, items: true, agreementDraft: true })
export const portfolioWorkInput = (input: PortfolioWorkInput) => portfolioWorkFields({ ...input, ...portfolioWorkParts(input) })
const portfolioWorkCreateFields = only<PortfolioWorkCreateInput>({ caseId: true, title: true, styles: true, areaPing: true, district: true, story: true, items: true, agreementDraft: true })
export const portfolioWorkCreateInput = (input: PortfolioWorkCreateInput) => portfolioWorkCreateFields({ ...input, ...portfolioWorkParts(input) })
export const portfolioOrderInput = only<PortfolioOrderInput>({ workIds: true })
export const portfolioSendInput = only<PortfolioSendInput>({ intakeId: true, label: true, workIds: true })
