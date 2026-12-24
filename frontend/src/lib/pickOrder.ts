export type PickOrder = Map<number, number>

export function placeByPick(ids: number[], order: PickOrder, id: number): number {
  const pick = order.get(id) ?? 0
  const later = ids.findIndex((other) => (order.get(other) ?? 0) > pick)
  return later < 0 ? ids.length : later
}
