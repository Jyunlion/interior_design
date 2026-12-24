export type Spec = { label: string; text: string }

export type SharedSpecs = { specs: Spec[]; everyone: boolean }

function mostUsed(texts: string[]): { text: string; count: number } {
  const counts = new Map<string, number>()
  for (const text of texts) {
    counts.set(text, (counts.get(text) ?? 0) + 1)
  }
  const [[text, count]] = [...counts].sort((a, b) => b[1] - a[1])
  return { text, count }
}

export function sharedSpecs(rows: Spec[][]): SharedSpecs {
  if (rows.length < 2) {
    return { specs: [], everyone: false }
  }
  const labels = [...new Set(rows.flat().map(({ label }) => label))]
  const shared = labels.flatMap((label) => {
    const { text, count } = mostUsed(rows.map((row) => row.find((spec) => spec.label === label)?.text ?? ''))
    return text && count * 2 > rows.length ? [{ label, text, count }] : []
  })
  return { specs: shared.map(({ label, text }) => ({ label, text })), everyone: shared.every(({ count }) => count === rows.length) }
}

export function ownSpecs(row: Spec[], shared: Spec[]): Spec[] {
  const different = row.filter(({ label, text }) => text && !shared.some((spec) => spec.label === label && spec.text === text))
  const unwritten = shared.filter(({ label }) => !row.some((spec) => spec.label === label && spec.text)).map(({ label }) => ({ label, text: '沒寫' }))
  return [...different, ...unwritten]
}

export function specsText(specs: Spec[]): string {
  return specs.map(({ label, text }) => `${label}：${text}`).join('・')
}
