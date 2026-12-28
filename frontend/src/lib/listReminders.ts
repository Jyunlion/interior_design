import type { MessageCase } from './myWords.ts'
import { toCaseClient } from './myWords.ts'

export function outletsReminderMessage(caseData: MessageCase, link: string): string {
  return toCaseClient(caseData, `之前傳給您的開關插座表，不知道您看過了嗎？水電會照這張表配線，封牆後要再加或移位就要敲牆；沒問題的話麻煩按確認，謝謝！\n${link}`, 'waiting')
}

export function cabinetsReminderMessage(caseData: MessageCase, link: string): string {
  return toCaseClient(caseData, `之前傳給您的櫃體表，不知道您看過了嗎？櫃子下料後就不能改尺寸；沒問題的話麻煩按確認，謝謝！\n${link}`, 'waiting')
}

export function lightsReminderMessage(caseData: MessageCase, link: string): string {
  return toCaseClient(caseData, `之前傳給您的燈具表，不知道您看過了嗎？天花板封好、開了孔以後，要加燈或換位置就得重做；沒問題的話麻煩按確認，謝謝！\n${link}`, 'waiting')
}

export function doorsReminderMessage(caseData: MessageCase, link: string): string {
  return toCaseClient(caseData, `之前傳給您的室內門表，不知道您看過了嗎？門框釘好、門訂做以後，要改大小或開的方向就得重做；沒問題的話麻煩按確認，謝謝！\n${link}`, 'waiting')
}

export function airconsReminderMessage(caseData: MessageCase, link: string): string {
  return toCaseClient(caseData, `之前傳給您的冷氣配置表，不知道您看過了嗎？管線配好、天花板封起來以後，再換位置就得拆開重做；沒問題的話麻煩按確認，謝謝！\n${link}`, 'waiting')
}
