export function shareUrl(token: string): string {
  return `${window.location.origin}/s/${token}`
}

export function shareUrlAt(token: string, place: string): string {
  return `${shareUrl(token)}#${place}`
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

export function messageWithLink(message: string, token: string): string {
  const url = token ? shareUrl(token) : ''
  return !url || message.includes(url) ? message : `${message}\n${url}`
}

export function agreedDesignPath(token: string): string {
  return `/s/${token}/final`
}
