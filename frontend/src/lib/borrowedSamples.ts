import type { BorrowedSample } from '../api/types.ts'
import { toVendor } from './myWords.ts'
import { addDays, formatDay } from './schedule.ts'
import { daysBetween } from './todos.ts'

export const maxBorrowedAtOnce = 20

const dueSoonDays = 2

export type ReturnState = 'late' | 'soon' | 'later'

export type VendorSamples = { vendor: string; samples: BorrowedSample[]; returnOn: string }

export function returnState(returnOn: string, today: string): ReturnState {
  if (returnOn < today) {
    return 'late'
  }
  return returnOn <= addDays(today, dueSoonDays) ? 'soon' : 'later'
}

export function returnText(returnOn: string, today: string): string {
  const days = daysBetween(today, returnOn)
  if (days < 0) {
    return `過了 ${-days} 天還沒還`
  }
  return `${days === 0 ? '今天' : days === 1 ? '明天' : formatDay(returnOn)}要還`
}

export function returnDayPicks(from: string): { label: string; on: string }[] {
  return [
    { label: '一週後', on: addDays(from, 7) },
    { label: '兩週後', on: addDays(from, 14) },
    { label: '一個月後', on: addDays(from, 30) },
  ]
}

export function groupBorrowed(samples: BorrowedSample[]): VendorSamples[] {
  const groups = new Map<string, BorrowedSample[]>()
  for (const sample of samples) {
    groups.set(sample.vendor, [...(groups.get(sample.vendor) ?? []), sample])
  }
  return [...groups]
    .map(([vendor, own]) => {
      const sorted = [...own].sort((a, b) => a.returnOn.localeCompare(b.returnOn) || a.id - b.id)
      return { vendor, samples: sorted, returnOn: sorted[0].returnOn }
    })
    .sort((a, b) => a.returnOn.localeCompare(b.returnOn) || a.vendor.localeCompare(b.vendor))
}

export function sampleTitle({ name, materialName, selectionName }: Pick<BorrowedSample, 'name' | 'materialName' | 'selectionName'>): string {
  return name || materialName || selectionName
}

export function sampleLabel(sample: Pick<BorrowedSample, 'name' | 'materialName' | 'selectionName' | 'borrowedOn'>): string {
  return sampleTitle(sample) || `${formatDay(sample.borrowedOn)}借的樣品`
}

export function vendorChoices(vendors: string[], value: string, shown = 8): string[] {
  const typed = value.trim().toLowerCase()
  if (typed === '') {
    return vendors.slice(0, shown)
  }
  if (vendors.includes(value.trim())) {
    return [...new Set([...vendors.slice(0, shown), value.trim()])]
  }
  return vendors.filter((vendor) => vendor.toLowerCase().includes(typed)).slice(0, shown)
}

type Told = Pick<BorrowedSample, 'name' | 'materialName' | 'selectionName' | 'borrowedOn'>

function listed(samples: Told[]): string {
  const names = samples.map(sampleTitle).filter(Boolean)
  const others = samples.length - names.length
  if (names.length === 0) {
    return ''
  }
  return `\n${[...names, ...(others > 0 ? [`其他 ${others} 件`] : [])].map((name) => `・${name}`).join('\n')}`
}

function borrowedDays(samples: Told[]): string {
  return [...new Set(samples.map(({ borrowedOn }) => borrowedOn))].sort().map(formatDay).join('、')
}

export function returnMessage(vendor: string, samples: Told[]): string {
  const names = listed(samples)
  return toVendor(vendor, `${borrowedDays(samples)}跟您借的 ${samples.length} 件樣品用完了，想約時間歸還${names ? `：${names}` : '。'}\n請問哪天方便拿過去，或是您會派人來收？謝謝！`)
}

export function extendMessage(vendor: string, samples: Told[], returnOn: string): string {
  return toVendor(vendor, `${borrowedDays(samples)}跟您借的 ${samples.length} 件樣品還在用，想延到 ${formatDay(returnOn)}再還，方便嗎？${listed(samples)}\n謝謝！`)
}
