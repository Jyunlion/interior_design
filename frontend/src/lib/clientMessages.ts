import type { Case, ChangeOrder, LineItemView, Quote } from '../api/types.ts'
import { changeOrderOverpaidText } from './changeOrderBilling.ts'
import { formatMoney, formatShortDate, todayInTaipei } from './format.ts'
import { toClient, type MessageKind } from './myWords.ts'
import { quoteDiffSummary, totalDeltaText } from './quoteDiff.ts'
import { formatDay } from './schedule.ts'

export type MessageCase = Pick<Case, 'name' | 'clientName'>

export function toCaseClient(caseData: MessageCase, body: string, kind?: MessageKind): string {
  const clientName = caseData.clientName.trim()
  return toClient(caseData.name.includes(clientName) ? '' : clientName, body, kind)
}

export function changeAmountText(total: number): string {
  if (total === 0) {
    return '金額不變'
  }
  return total > 0 ? `追加 ${formatMoney(total)}` : `減少 ${formatMoney(-total)}`
}

export function changeOrderSummary(items: Pick<LineItemView, 'quantityMilli'>[], total: number): string {
  const added = items.filter((item) => item.quantityMilli >= 0).length
  const removed = items.length - added
  const counts = [added > 0 && `追加 ${added} 項`, removed > 0 && `減項 ${removed} 項`].filter(Boolean).join('、')
  return `本單${counts}，合計${changeAmountText(total)}`
}

export function quoteMessage(
  caseData: MessageCase,
  quote: Pick<Quote, 'version' | 'total'> & Partial<Pick<Quote, 'validUntil' | 'versionDiff' | 'tax' | 'resentAt' | 'designCredit' | 'replacesVersion'>>,
  note = '',
): string {
  const taxNote = quote.tax ? `（含 5% 營業稅 ${formatMoney(quote.tax)}）` : ''
  const creditNote = quote.designCredit ? `這個總計已扣掉設計費折抵 ${formatMoney(quote.designCredit)}，不用再另外扣。` : ''
  const validity = quote.validUntil ? `，報價有效至 ${formatDay(quote.validUntil)}` : ''
  const marks = [quote.replacesVersion && `取代第 ${quote.replacesVersion} 版`, quote.resentAt && `${formatShortDate(quote.resentAt)} 更新`].filter(Boolean)
  const updated = marks.length > 0 ? `（${marks.join('，')}，請以這份為準）` : ''
  const head = `「${caseData.name}」第 ${quote.version} 版報價${updated}${quote.designCredit ? '總計' : '共'} ${formatMoney(quote.total)}${taxNote}${validity}`
  const ask = '請點連結看明細，確認無誤後按「我確認」：'
  const changes = quote.versionDiff ? quoteDiffSummary(quote.versionDiff) || (quote.replacesVersion ? `這版${totalDeltaText(quote.versionDiff.totalDelta)}` : '') : ''
  const details = [creditNote, changes && `${changes}。`, note.trim()].filter(Boolean)
  return toCaseClient(caseData, details.length > 0 ? [`${head}。`, ...details, ask].join('\n') : `${head}，${ask}`, 'quote')
}

export function replyByText(replyBy: string, today: string): string {
  if (!replyBy) {
    return ''
  }
  return replyBy < today ? '儘快' : `於 ${formatDay(replyBy)}前`
}

export function changeOrderMessage(
  caseData: MessageCase,
  order: Pick<ChangeOrder, 'number' | 'title' | 'total' | 'replyBy' | 'tax'> & Partial<Pick<ChangeOrder, 'billing'>>,
  today = todayInTaipei(),
): string {
  const deadline = replyByText(order.replyBy, today)
  const taxNote = order.tax ? '（含 5% 營業稅）' : ''
  const overpaid = order.total < 0 ? changeOrderOverpaidText(order.billing) : ''
  const overpaidNote = overpaid ? `。${overpaid}` : ''
  return toCaseClient(caseData, `「${caseData.name}」變更單 #${order.number}「${order.title}」${changeAmountText(order.total)}${taxNote}${overpaidNote}，請${deadline}點連結確認是否同意：`, 'changeOrder')
}

export function acceptanceMessage(caseData: MessageCase): string {
  return toCaseClient(caseData, `「${caseData.name}」驗收缺失與改善進度都在這裡。還有要修的地方，直接在裡面拍照圈給我；全部改好後可以直接在連結上簽認驗收：`)
}

export function unfinishedAcceptanceMessage(caseData: MessageCase): string {
  return toCaseClient(caseData, `「${caseData.name}」目前登記的缺失和改善進度都在這裡，工程全部做完後，我會再請您簽認驗收：`)
}

export function progressMessage(caseData: MessageCase, beforeSiteWork = false): string {
  const contents = beforeSiteWork ? '目前進度和要您確認的項目' : '施工進度與付款紀錄'
  return toCaseClient(caseData, `「${caseData.name}」${contents}都在這裡：`)
}

export function selectionMessage(caseData: MessageCase, title: string, options: number): string {
  return toCaseClient(caseData, `「${caseData.name}」的「${title}」${options > 1 ? `有 ${options} 款，麻煩看過選一款` : '麻煩看過，可以的話直接確認'}：`, 'selection')
}

export function selectionsMessage(caseData: MessageCase): string {
  return toCaseClient(caseData, `「${caseData.name}」這次討論的選材整理在這裡，麻煩對照樣品看過，沒問題的話直接在連結上確認：`, 'selection')
}
