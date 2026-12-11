export function calendarFeedUrl(token: string, origin = window.location.origin): string {
  return `${origin}/api/calendar/${token}.ics`
}

export function webcalUrl(url: string): string {
  return url.replace(/^https?:/, 'webcal:')
}
