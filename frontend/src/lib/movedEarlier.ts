export function movedEarlier<T>(values: T[], index: number): T[] {
  if (index <= 0 || index >= values.length) {
    return values
  }
  const moved = [...values]
  moved.splice(index - 1, 2, values[index], values[index - 1])
  return moved
}
