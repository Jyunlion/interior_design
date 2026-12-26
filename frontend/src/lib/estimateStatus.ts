import type { Estimate, EstimateRange } from '../api/types.ts'
import { unbrokenMoney } from './format.ts'

export function estimateStatus({ status, givenAt }: Pick<Estimate, 'status' | 'givenAt'>): { status: string; label?: string } {
  if (status === 'draft') {
    return { status }
  }
  return givenAt ? { status: 'sent', label: '已傳給業主' } : { status: 'draft', label: '還沒傳給業主' }
}

export function rangeText({ low, high }: EstimateRange): string {
  return low === high ? unbrokenMoney(low) : `${unbrokenMoney(low)}～${high.toLocaleString('en-US')}`
}
