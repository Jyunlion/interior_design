const maxWanTyped = 9999

export function inWan(text: string): string {
  const typed = text.normalize('NFKC').trim()
  return /^\d{1,4}(\.\d{1,4})?$/.test(typed) && Number(typed) > 0 && Number(typed) <= maxWanTyped ? `${typed}萬` : ''
}
