export type MeasureText = (text: string, size: number, bold: boolean) => number

const neverStartsALine = /^[，。、；：！？）」』】〕》〉％%,.;:!?)\]}・～]/
const neverEndsALine = /[（「『【〔《〈([{]$/
const parts = /[\u0021-\u007e\u00c0-\u024f×φ°²]+|\s+|[^\s]/gu

function joined(text: string): string[] {
  const pieces: string[] = []
  for (const part of text.match(parts) ?? []) {
    const last = pieces.at(-1)
    if (last && last.trim() !== '' && (neverStartsALine.test(part) || neverEndsALine.test(last))) {
      pieces[pieces.length - 1] = last + part
    } else {
      pieces.push(part)
    }
  }
  return pieces
}

function broken(part: string, fits: (text: string) => boolean): string[] {
  if (fits(part)) {
    return [part]
  }
  const pieces: string[] = []
  for (const letter of part) {
    const last = pieces.at(-1)
    if (last !== undefined && fits(last + letter)) {
      pieces[pieces.length - 1] = last + letter
    } else {
      pieces.push(letter)
    }
  }
  return pieces
}

function shortened(line: string, fits: (text: string) => boolean): string {
  const letters = [...line.trimEnd()]
  while (letters.length > 1 && !fits(`${letters.join('').trimEnd()}…`)) {
    letters.pop()
  }
  return `${letters.join('').trimEnd()}…`
}

function withoutLoneLetter(lines: string[]): string[] {
  const last = lines.at(-1) ?? ''
  const before = [...(lines.at(-2) ?? '')]
  const letter = before.at(-1) ?? ''
  if ([...last].length !== 1 || before.length < 4 || !/\p{Script=Han}/u.test(letter) || neverEndsALine.test(before.at(-2) ?? '')) {
    return lines
  }
  return [...lines.slice(0, -2), before.slice(0, -1).join('').trimEnd(), letter + last]
}

export function wrapText(text: string, width: number, mostLines: number, size: number, bold: boolean, measure: MeasureText): string[] {
  const fits = (line: string) => measure(line, size, bold) <= width
  const lines: string[] = []
  for (const part of joined(text.trim().replace(/\s+/g, ' ')).flatMap((one) => broken(one, fits))) {
    const last = lines.at(-1)
    if (last === undefined) {
      lines.push(part)
    } else if (fits((last + part).trimEnd())) {
      lines[lines.length - 1] = last + part
    } else if (part.trim() !== '') {
      lines.push(part)
    }
  }
  const shown = lines.slice(0, mostLines).map((line) => line.trimEnd())
  return lines.length > mostLines ? [...shown.slice(0, -1), shortened(`${shown.at(-1)}${lines[mostLines]}`, fits)] : withoutLoneLetter(shown)
}

const amounts = /(?:每\s*(?:坪|才|片|尺|組|式|㎡|m²)\s*)?(?:(?:NT\$?|\$|＄|TWD)\s*[\d０-９][\d０-９,，.]*\s*(?:萬|元|塊)?|[\d０-９][\d０-９,，.]*\s*(?:萬元|萬|元(?![件素])|塊錢))(?:\s*[/／]\s*(?:㎡|m²|[\p{Script=Han}]{1,2}))?/giu

export function withoutPrices(text: string): string {
  if (!text.match(amounts)) {
    return text.trim()
  }
  return text
    .replace(amounts, ' ')
    .replace(/[（(]\s*[)）]/g, ' ')
    .replace(/(?:單價|售價|價格|報價|特價|價差|加價)\s*[:：]?/g, ' ')
    .replace(/\s*([,，、;；])(?:\s*[,，、;；])+/g, '$1')
    .replace(/^[\s,，、;；/／]+|[\s,，、;；/／]+$/g, '')
    .replace(/\s+/g, ' ')
}
