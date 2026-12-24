export function screenUrl(url: string): string {
  return url.startsWith('blob:') ? url : `${url}?size=screen`
}
