const noBreak = '\u00a0'

export function unbrokenSize(text: string): string {
  return text.replace(/([寬深高]) (\d)/g, `$1${noBreak}$2`).replace(/ cm/g, `${noBreak}cm`)
}
