import type { ConstructionContract } from '../api/types.ts'
import { formatMoney, todayInTaipei } from './format.ts'
import { formatDay } from './dateText.ts'
import type { MessageCase } from './myWords.ts'
import { toCaseClient } from './myWords.ts'

type SentContract = Pick<ConstructionContract, 'version' | 'signableFrom'> & { facts: Pick<ConstructionContract['facts'], 'total' | 'taxRate'> }

export function contractMessage(caseData: MessageCase, { version, signableFrom, facts }: SentContract, today = todayInTaipei()): string {
  const ready = version > 1 ? `工程合約書更新成第 ${version} 版了` : '工程合約書整理好了'
  const total = `合約總價 ${formatMoney(facts.total)}${facts.taxRate > 0 ? '（含稅）' : ''}`
  const ask = signableFrom > today ? `請點連結慢慢看，有問題可以直接在連結上問我；${formatDay(signableFrom)}起可以在同一個連結簽名：` : '請點連結看完，有問題可以直接在連結上問我；沒問題的話請在連結上簽名：'
  return toCaseClient(caseData, `「${caseData.name}」的${ready}，${total}。${ask}`)
}

export function contractReminderMessage(caseData: MessageCase, total: number, link: string): string {
  return toCaseClient(caseData, `之前傳給您的工程合約書（合約總價 ${formatMoney(total)}），不知道您看過了嗎？有問題都可以在連結上問我；沒問題的話麻煩在連結上簽名，謝謝！\n${link}`, 'waiting')
}
