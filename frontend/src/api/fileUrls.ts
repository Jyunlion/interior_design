import type { StudioLogo } from './types.ts'

export function photoUrl(id: number): string {
  return `/api/photos/${id}`
}

export function thumbUrl(url: string): string {
  return `${url}?size=thumb`
}

export type SignatureKind = 'quote' | 'change_order' | 'acceptance' | 'settlement' | 'drawing' | 'handover' | 'design_agreement' | 'construction_contract'

export function signatureUrl(kind: SignatureKind, id: number): string {
  return `/api/signatures/${kind}/${id}`
}

export function documentFileUrl(id: number): string {
  return `/api/documents/${id}/file`
}

export function studioLogoUrl(logo: StudioLogo): string {
  return `/api/studio-logo/${logo.version}`
}
