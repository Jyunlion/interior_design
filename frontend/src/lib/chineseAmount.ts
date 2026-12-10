const digits = ['零', '壹', '貳', '參', '肆', '伍', '陸', '柒', '捌', '玖']
const placeUnits = ['', '拾', '佰', '仟']
const groupUnits = ['', '萬', '億', '兆']

function groupInChinese(group: number): string {
  let text = ''
  let zero = false
  for (let place = 3; place >= 0; place -= 1) {
    const digit = Math.floor(group / 10 ** place) % 10
    if (digit === 0) {
      zero = text !== ''
      continue
    }
    if (zero) {
      text += '零'
      zero = false
    }
    text += digits[digit] + placeUnits[place]
  }
  return text
}

export function amountInChinese(amount: number): string {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    return ''
  }
  if (amount === 0) {
    return '零元整'
  }
  const groups: number[] = []
  for (let rest = amount; rest > 0; rest = Math.floor(rest / 10000)) {
    groups.push(rest % 10000)
  }
  let text = ''
  let gap = false
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index]
    if (group === 0) {
      gap = text !== ''
      continue
    }
    if (text && (gap || group < 1000)) {
      text += '零'
    }
    text += groupInChinese(group) + groupUnits[index]
    gap = false
  }
  return `${text}元整`
}
