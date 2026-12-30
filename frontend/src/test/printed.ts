export function printedText(): string {
  const copy = document.body.cloneNode(true) as HTMLElement
  copy.querySelectorAll('.no-print, .private-part, .action-bar').forEach((hidden) => hidden.remove())
  return `${copy.textContent} ${[...copy.querySelectorAll('input')].map(({ value }) => value).join(' ')}`
}
