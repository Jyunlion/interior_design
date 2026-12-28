import { leftOpenText } from './leftOpen.ts'
import type { MessageCase } from './myWords.ts'
import { toCaseClient } from './myWords.ts'
import type { OpenRow } from './openRows.ts'
import { openRowsText } from './openRowsText.ts'

export function openListMessage(caseData: MessageCase, name: string, rows: OpenRow[], total: number, again: boolean): string {
  const open = `${leftOpenText(rows.length)}（${openRowsText(rows)}）`
  const start = again ? `「${caseData.name}」的${name}有更新，改了哪裡都標在最上面` : `「${caseData.name}」的${name}先給您看`
  if (rows.length === total) {
    return toCaseClient(caseData, `${start}，${open}。麻煩點連結看看，想改或想問都可以直接寫。現在還不用確認，我定好會再傳給您：`)
  }
  return toCaseClient(caseData, `${start}：${total - rows.length} 項定好了，${open}。麻煩點連結看看，想改或想問都可以直接寫；定好的沒問題請按確認，沒定的等我定好再傳給您確認：`)
}
