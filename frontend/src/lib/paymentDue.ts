import { formatDay, addDays } from './dateText.ts'

export const defaultPaymentDueDays = 7
export const maxPaymentDueDaysAway = 365
export const paymentDuePresets = [defaultPaymentDueDays, 14, 30]

export function defaultPaymentDue(today: string): string {
  return addDays(today, defaultPaymentDueDays)
}

export function plannedDueText(dueOn: string, today: string): string {
  const chosen = dueOn || defaultPaymentDue(today)
  return `付款期限 ${formatDay(chosen)}${chosen === defaultPaymentDue(today) ? `，請款後 ${defaultPaymentDueDays} 天` : ''}`
}

type ChangedDue = { dueOn?: string; dueChangedFrom?: string }

export function dueChangedText({ dueOn, dueChangedFrom }: ChangedDue): string {
  return dueOn && dueChangedFrom ? `設計師已把付款期限從 ${formatDay(dueChangedFrom)}改成 ${formatDay(dueOn)}` : ''
}

export function shareDueText(dueOn: string, dueChangedFrom?: string): string {
  return dueChangedFrom ? `付款期限改為 ${formatDay(dueOn)}，原訂 ${formatDay(dueChangedFrom)}` : `請於 ${formatDay(dueOn)}前付款`
}
