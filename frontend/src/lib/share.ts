import { linkBeforeClosing } from './myWords.ts'

export function shareUrl(token: string): string {
  return `${window.location.origin}/s/${token}`
}

export function shareUrlAt(token: string, place: string): string {
  return place ? `${shareUrl(token)}#${place}` : shareUrl(token)
}

export function lineShareUrl(message: string): string {
  return `https://line.me/R/share?text=${encodeURIComponent(message)}`
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export const defectsPlace = 'defects'

export function messageWithLink(message: string, token: string, place = ''): string {
  const url = token ? shareUrlAt(token, place) : ''
  return !url || message.includes(url) ? message : linkBeforeClosing(message, url)
}

export function agreedDesignPath(token: string): string {
  return `/s/${token}/final`
}
