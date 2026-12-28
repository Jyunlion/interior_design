export function bulkResultMessage(added: number, skipped: number): string {
  const parts = [added > 0 ? `已加入 ${added} 項` : '沒有新增待辦']
  if (skipped > 0) {
    parts.push(`${skipped} 項已有相同的未完成待辦，已略過`)
  }
  return parts.join('，')
}
