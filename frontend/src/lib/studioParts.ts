import type { BackupStatus, Studio, StudioLogo, StudioPatch } from '../api/types.ts'
import { formatMoney, formatShortDateTime } from './format.ts'
import { noStyle } from './messageStyle.ts'
import { quoteValidDays as defaultQuoteValidDays } from './quoteValidity.ts'
import { studioPalettes } from './studioPalettes.ts'
import { holderMissing, partsToFill, type StudioFormPart } from './studioProfile.ts'

export type StudioPart = StudioFormPart | 'wording' | 'calendar' | 'backup' | 'devices'

export const studioPartTitles: Record<StudioPart, string> = {
  brand: '品牌',
  contact: '聯絡方式',
  bank: '匯款帳號',
  quote: '報價預設',
  wording: '訊息口氣',
  calendar: '訂閱行事曆',
  backup: '備份',
  devices: '登入的裝置',
}

export function asStudioPart(raw: string | undefined): StudioPart | null {
  return raw !== undefined && Object.hasOwn(studioPartTitles, raw) ? (raw as StudioPart) : null
}

const formParts: readonly StudioPart[] = ['brand', 'contact', 'bank', 'quote'] satisfies StudioFormPart[]

export function isFormPart(part: StudioPart): part is StudioFormPart {
  return formParts.includes(part)
}

const partFields: Record<StudioFormPart, (studio: Studio) => StudioPatch> = {
  brand: ({ name, color }) => ({ name, color }),
  contact: ({ phone, lineId, taxId, address }) => ({ phone, lineId, taxId, address }),
  bank: ({ bankName, bankAccount, accountName }) => ({ bankName, bankAccount, accountName }),
  quote: ({ targetMarginPercent, quoteValidDays, issuesInvoices }) => ({ targetMarginPercent, quoteValidDays, issuesInvoices }),
}

export function fieldsOf(studio: Studio, part: StudioFormPart): StudioPatch {
  return partFields[part](studio)
}

const joined = (words: (string | false | null | undefined)[]) => words.filter(Boolean).join('・')

function colorName(color: string | undefined): string {
  return color ? (studioPalettes.find(({ hex }) => hex === color)?.name ?? color.toUpperCase()) : '預設色'
}

function accountEnding(account: string): string {
  const digits = account.replace(/\D/g, '')
  return digits.length > 5 ? `末五碼 ${digits.slice(-5)}` : account
}

export type RowNote = { text: string; missing?: boolean }

const missingNotes: Partial<Record<StudioFormPart, string>> = { brand: '還沒填名稱', contact: '還沒填電話或 LINE', bank: '還沒填帳號' }

export function studioRowNote(studio: Studio, part: StudioFormPart, logo: StudioLogo | null): RowNote {
  if (partsToFill(studio, 'payment').includes(part)) {
    return { text: missingNotes[part] ?? '', missing: true }
  }
  if (part === 'brand') {
    return { text: joined([studio.name, logo && '有標誌', colorName(studio.color)]) }
  }
  if (part === 'contact') {
    return { text: joined([studio.phone, studio.lineId && `LINE ${studio.lineId}`, studio.taxId && '有統編']) }
  }
  if (part === 'bank') {
    return { text: joined([studio.bankName, accountEnding(studio.bankAccount), holderMissing(studio) && '還沒填戶名']) }
  }
  return {
    text: joined([
      '備註與條款',
      `有效 ${studio.quoteValidDays ?? defaultQuoteValidDays} 天`,
      studio.issuesInvoices ? '加 5% 營業稅' : '不加營業稅',
      studio.targetMarginPercent > 0 && `目標毛利 ${studio.targetMarginPercent}%`,
    ]),
  }
}

export function wordingNote({ messageStyle = noStyle }: Studio): string {
  const { client, crew, kinds } = messageStyle
  const written = [client, crew, ...Object.values(kinds)].some(({ opening, closing }) => opening || closing)
  return joined([client.hello || '您好', crew.title === 'none' ? '師傅只叫名字' : crew.title || '師傅', written && '有自己的開頭或結尾'])
}

export function backupNote({ lastExportAt, lastAutoBackupAt }: Pick<BackupStatus, 'lastExportAt' | 'lastAutoBackupAt'>): string {
  return joined([lastExportAt ? `下載 ${formatShortDateTime(lastExportAt)}` : '還沒下載過', lastAutoBackupAt && `自動 ${formatShortDateTime(lastAutoBackupAt)}`])
}

export function tradesNote(templates: { example: boolean }[]): string {
  return templates.length === 0 ? '還沒有內容' : `${templates.length} 個工種${templates.every(({ example }) => example) ? '・都是範例' : ''}`
}

export function checksNote(templates: { example: boolean; lines: string[] }[]): string {
  const checks = templates.reduce((sum, { lines }) => sum + lines.length, 0)
  return checks === 0 ? '還沒有內容' : `${checks} 項${templates.every(({ example }) => example) ? '・都是範例' : ''}`
}

export function costsNote(monthlyTotal: number): string {
  return monthlyTotal > 0 ? `平均每月 ${formatMoney(monthlyTotal)}` : '還沒填'
}
