export function isLineInAppBrowser(userAgent: string): boolean {
  return /(^|[^A-Za-z])Line\//.test(userAgent)
}
