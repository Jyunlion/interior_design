import type { CrewBankAccount } from '../api/types.ts'
import { halfWidth } from './format.ts'

export type Bank = { code: string; name: string; also?: string }

const banks: Bank[] = [
  { code: '822', name: '中國信託', also: '中信' },
  { code: '700', name: '郵局', also: '中華郵政' },
  { code: '013', name: '國泰世華', also: '國泰' },
  { code: '808', name: '玉山銀行' },
  { code: '004', name: '台灣銀行', also: '臺灣銀行 台銀' },
  { code: '005', name: '土地銀行', also: '土銀' },
  { code: '006', name: '合作金庫', also: '合庫' },
  { code: '007', name: '第一銀行', also: '一銀' },
  { code: '008', name: '華南銀行', also: '華銀' },
  { code: '009', name: '彰化銀行', also: '彰銀' },
  { code: '011', name: '上海商銀', also: '上海銀行' },
  { code: '012', name: '台北富邦', also: '富邦 北富銀' },
  { code: '016', name: '高雄銀行' },
  { code: '017', name: '兆豐銀行' },
  { code: '048', name: '王道銀行' },
  { code: '050', name: '台灣企銀', also: '臺灣企銀 台企銀' },
  { code: '052', name: '渣打銀行' },
  { code: '053', name: '台中銀行' },
  { code: '054', name: '京城銀行' },
  { code: '081', name: '滙豐銀行', also: '匯豐' },
  { code: '101', name: '瑞興銀行' },
  { code: '102', name: '華泰銀行' },
  { code: '103', name: '新光銀行' },
  { code: '108', name: '陽信銀行' },
  { code: '118', name: '板信銀行' },
  { code: '147', name: '三信銀行' },
  { code: '803', name: '聯邦銀行' },
  { code: '805', name: '遠東銀行', also: '遠銀' },
  { code: '806', name: '元大銀行' },
  { code: '807', name: '永豐銀行' },
  { code: '809', name: '凱基銀行' },
  { code: '810', name: '星展銀行' },
  { code: '812', name: '台新銀行' },
  { code: '816', name: '安泰銀行' },
  { code: '823', name: '將來銀行' },
  { code: '824', name: '連線銀行', also: 'LINE Bank 賴銀行' },
  { code: '826', name: '樂天銀行' },
]

const suggestedAtOnce = 4

export function bankText({ code, name }: Pick<Bank, 'code' | 'name'>): string {
  return [code, name].filter(Boolean).join(' ')
}

export function readBank(text: string): Pick<Bank, 'code' | 'name'> | null {
  const typed = halfWidth(text).trim()
  const numbered = /^(\d{3})(?!\d)\s*(.*)$/.exec(typed)
  if (numbered) {
    const [, code, name] = numbered
    return { code, name: name || (banks.find((bank) => bank.code === code)?.name ?? '') }
  }
  const named = suggestedBanks(typed)
  return typed && named.length === 1 ? named[0] : null
}

export function suggestedBanks(text: string): Bank[] {
  const typed = halfWidth(text).trim().toLowerCase()
  const words = ({ code, name, also = '' }: Bank) => `${code} ${name} ${also}`.toLowerCase()
  return banks.filter((bank) => words(bank).includes(typed)).slice(0, suggestedAtOnce)
}

export function accountDigits(text: string): string {
  return halfWidth(text).replace(/[\s\-–_]/g, '')
}

export function spacedAccount(accountNo: string): string {
  return accountNo.replace(/(\d{4})(?=\d)/g, '$1 ')
}

export type AccountDraft = { bank: string; accountNo: string; holder: string }

export type AccountRead = { account: CrewBankAccount } | { field: 'bank' | 'accountNo'; error: string }

export function readAccount({ bank, accountNo, holder }: AccountDraft): AccountRead {
  const read = readBank(bank)
  if (!read) {
    return { field: 'bank', error: bank.trim() ? '找不到這家銀行，請填 3 位數的銀行代碼' : '請填銀行，或 3 位數的銀行代碼' }
  }
  const digits = accountDigits(accountNo)
  if (!/^\d{6,16}$/.test(digits)) {
    return { field: 'accountNo', error: '帳號請填 6 到 16 位數字' }
  }
  return { account: { bankCode: read.code, bankName: read.name, accountNo: digits, holder: holder.trim() } }
}
