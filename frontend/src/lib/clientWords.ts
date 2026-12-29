const numeral = '[\\d.零〇一二三四五六七八九十兩百千仟萬]'
const pricedUnit = '[工天日坪尺才米間個支組處樘式車趟人]'
const beforeAmount = '(?:追加|加價|加收|多收|補貼|補|加|收|算|要|報)'
const lead = /(?:追加|加價|補貼|補|加|收|算|要|需|報|報價|工錢|工資|費用|價錢|師傅|另外|再|多|大概|大約|約|差不多|總共|共|一共|是|\s)+$/
const minKeptRunes = 4

const amount = new RegExp(
  [
    '(?:NT\\s?\\$?|\\$)\\s*\\d',
    `${numeral}+\\s*(?:元|圓|塊錢)`,
    `${numeral}+\\s*塊(?:$|[^磚磁板石玻木片布地])`,
    '[\\d.一二三四五六七八九十兩]+\\s*(?:[千仟萬]|[kK])(?:$|[^瓦瓩A-Za-z\\d.])',
    `${beforeAmount}\\s*\\d{3,}(?:$|[^\\d\\s.公米尺寸片個組支顆坪塊條根張處伏瓦流號月年天度cmkvwCMKVW%％])\\s*`,
    `${beforeAmount}\\s*\\d{3,}\\s*$`,
    `[一每]${pricedUnit}\\s*\\d{3,}(?:\\s*$|[^\\d\\s.公米尺寸片個組支顆坪塊條根張處伏瓦流號月年天度cmkvwCMKVW%％])`,
    `\\d{3,}\\s*(?:[/／]|[一每])\\s*${pricedUnit}`,
  ].join('|'),
)

type Clause = { text: string; end: string }

function clausesOf(line: string): Clause[] {
  return [...line.replace(/(\d),(\d{3})/g, '$1$2').matchAll(/([^，,。！？!?；;、]*)([，,。！？!?；;、]*)/g)]
    .map(([, text, end]) => ({ text, end }))
    .filter(({ text, end }) => text !== '' || end !== '')
}

function asks({ text, end }: Clause): boolean {
  return /[？?]/.test(end) || /[嗎呢吧]\s*$/.test(text)
}

function lineWithoutAmounts(line: string): string {
  let kept = ''
  let dropped = false
  for (const clause of clausesOf(line)) {
    const at = clause.text.search(amount)
    if (at < 0) {
      if (!dropped || !asks(clause)) {
        kept += clause.text + clause.end
      }
      dropped = dropped && asks(clause)
      continue
    }
    dropped = true
    const before = clause.text.slice(0, at).replace(lead, '')
    if (Array.from(before.trim()).length >= minKeptRunes) {
      kept += `${before}，`
    }
  }
  return kept.replace(/[，,、；;\s]+$/, '')
}

export function amountIn(text: string): string {
  return text.split('\n').flatMap(clausesOf).find((clause) => amount.test(clause.text))?.text.trim() ?? ''
}

export function withoutAmounts(text: string): string {
  if (amountIn(text) === '') {
    return text
  }
  return text.split('\n').map((line) => (amountIn(line) ? lineWithoutAmounts(line) : line)).filter((line) => line.trim() !== '').join('\n')
}
