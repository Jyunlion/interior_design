export type PayBalance = { left: number; over: number }

export function payBalance(agreed: number, charged: number): PayBalance {
  return { left: Math.max(0, agreed - charged), over: Math.max(0, charged - agreed) }
}
