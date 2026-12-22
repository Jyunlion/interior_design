import type { InvoiceBuyerType, InvoiceInfoInput, MilestoneKind } from '../api/types.ts'
import { formatMoney } from './format.ts'

const businessIdWeights = [1, 2, 1, 2, 1, 2, 4, 1]
const amountFormat = new Intl.NumberFormat('zh-TW')

export const emptyInvoiceInfo: InvoiceInfoInput = { buyerType: '', buyerName: '', taxId: '', carrier: '' }

export const buyerTypeLabels: Record<InvoiceBuyerType, string> = { '': '不填', personal: '個人', company: '公司' }

export function validBusinessId(id: string): boolean {
  if (!/^\d{8}$/.test(id)) {
    return false
  }
  const sum = [...id].reduce((total, digit, index) => {
    const product = Number(digit) * businessIdWeights[index]
    return total + Math.floor(product / 10) + (product % 10)
  }, 0)
  return sum % 5 === 0 || (id[6] === '7' && (sum + 1) % 5 === 0)
}

export function validMobileBarcode(code: string): boolean {
  return /^\/[0-9A-Z.+-]{7}$/.test(code)
}

export function normalizeInvoiceInfo(form: InvoiceInfoInput): InvoiceInfoInput {
  const buyerName = form.buyerName.trim()
  switch (form.buyerType) {
    case 'company':
      return { buyerType: 'company', buyerName, taxId: form.taxId.trim(), carrier: '' }
    case 'personal':
      return { buyerType: 'personal', buyerName, taxId: '', carrier: form.carrier.trim().toUpperCase() }
    default:
      return emptyInvoiceInfo
  }
}

export function invoiceInfoError(form: InvoiceInfoInput): string {
  const info = normalizeInvoiceInfo(form)
  if (info.buyerType === 'company') {
    if (!info.buyerName) {
      return '請填寫發票抬頭'
    }
    if ([...info.buyerName].length > 60) {
      return '發票抬頭請在 60 字以內'
    }
    if (!validBusinessId(info.taxId)) {
      return '統一編號不正確，請確認 8 位數字'
    }
  }
  if (info.buyerType === 'personal') {
    if ([...info.buyerName].length > 30) {
      return '買受人姓名請在 30 字以內'
    }
    if (info.carrier && !validMobileBarcode(info.carrier)) {
      return '手機條碼載具是「/」加 7 碼英數字，例：/ABC1234'
    }
  }
  return ''
}

export function sameInvoiceInfo(a: InvoiceInfoInput, b: InvoiceInfoInput): boolean {
  const left = normalizeInvoiceInfo(a)
  const right = normalizeInvoiceInfo(b)
  return left.buyerType === right.buyerType && left.buyerName === right.buyerName && left.taxId === right.taxId && left.carrier === right.carrier
}

export function invoiceInfoSummary(info: InvoiceInfoInput, clientName = ''): string {
  if (info.buyerType === 'company') {
    return `公司・${info.buyerName}・統編 ${info.taxId}`
  }
  if (info.buyerType === 'personal') {
    return ['個人', info.buyerName || clientName, info.carrier && `載具 ${info.carrier}`].filter(Boolean).join('・')
  }
  return ''
}

export function splitTaxIncluded(amount: number): { net: number; tax: number } {
  const net = Math.round((amount * 100) / 105)
  return { net, tax: amount - net }
}

const itemNames: Record<MilestoneKind, string> = { construction: '室內裝修工程款', design: '室內設計費', advance: '代墊款' }

export function invoiceItemName(kind: MilestoneKind | undefined, name: string): string {
  const base = itemNames[kind ?? 'construction']
  return name.trim() ? `${base}（${name.trim()}）` : base
}

type InvoiceCopy = { info: InvoiceInfoInput | null | undefined; clientName: string; kind?: MilestoneKind; name: string; amount: number }

export function invoiceCopyText({ info, clientName, kind, name, amount }: InvoiceCopy): string {
  const { net, tax } = splitTaxIncluded(amount)
  const buyer: string[] = []
  if (info?.buyerType === 'company') {
    buyer.push(`買受人：${info.buyerName}`, `統一編號：${info.taxId}`)
  } else {
    buyer.push(`買受人：${info?.buyerName || clientName || '（未填）'}${info ? '' : '（未填發票資訊）'}`)
    if (info?.carrier) {
      buyer.push(`載具：${info.carrier}`)
    }
  }
  return [
    ...buyer,
    `品名：${invoiceItemName(kind, name)}`,
    `金額（含稅）：${formatMoney(amount)}`,
    `銷售額：${amountFormat.format(net)}`,
    `稅額：${amountFormat.format(tax)}`,
  ].join('\n')
}
