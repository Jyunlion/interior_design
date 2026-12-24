export type MoneyView = 'collect' | 'pay'

const moneyViewKey = 'moneyView'

const payAnchors = ['pay', 'payables', 'paid']

export function viewOfAnchor(anchor: string): MoneyView | null {
  if (!anchor) {
    return null
  }
  return payAnchors.includes(anchor) ? 'pay' : 'collect'
}

export function rememberedMoneyView(): MoneyView {
  try {
    return localStorage.getItem(moneyViewKey) === 'pay' ? 'pay' : 'collect'
  } catch {
    return 'collect'
  }
}

export function rememberMoneyView(view: MoneyView): void {
  try {
    localStorage.setItem(moneyViewKey, view)
  } catch {
    return
  }
}
