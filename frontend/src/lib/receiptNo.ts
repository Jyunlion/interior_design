import { useState } from 'react'
import { api } from '../api/client.ts'
import { type Needed, useLoaded } from './useLoaded.ts'

const uniformInvoicePattern = /^([A-Za-z]{2})(?:-|－|\s)?(\d{8})$/

export const uniformInvoiceHint = '統一發票號碼是 2 個英文字母加 8 個數字'

export function normalizeReceiptNo(value: string): string {
  const trimmed = value.trim()
  const match = uniformInvoicePattern.exec(trimmed)
  return match ? `${match[1].toUpperCase()}-${match[2]}` : trimmed
}

export const inputInvoiceError = '進項發票號碼要是 2 個英文字母加 8 個數字，例如 AB-12345678'

export function parseInputInvoiceNo(value: string): string | null {
  const compact = value.normalize('NFKC').replace(/[\s\-‐–—]/g, '').toUpperCase()
  if (compact === '') {
    return ''
  }
  return /^[A-Z]{2}[0-9]{8}$/.test(compact) ? `${compact.slice(0, 2)}-${compact.slice(2)}` : null
}

export function isUniformInvoice(value: string): boolean {
  return uniformInvoicePattern.test(value.trim())
}

export function receiptNoHint(value: string, issuesInvoices: boolean): string {
  return issuesInvoices && value.trim() !== '' && !isUniformInvoice(value) ? uniformInvoiceHint : ''
}

let rememberedIssuesInvoices: boolean | null = null

export function rememberIssuesInvoices(issuesInvoices: unknown) {
  if (typeof issuesInvoices === 'boolean') {
    rememberedIssuesInvoices = issuesInvoices
  }
}

export function forgetIssuesInvoices() {
  rememberedIssuesInvoices = null
}

async function loadIssuesInvoices(): Promise<boolean> {
  const { issuesInvoices } = await api.getStudio()
  rememberIssuesInvoices(issuesInvoices)
  return issuesInvoices === true
}

export type InvoiceSetting = Needed & { issuesInvoices: boolean }

export function useInvoiceSetting(): InvoiceSetting {
  const [remembered] = useState(rememberedIssuesInvoices)
  const { phase, reload, value } = useLoaded(remembered === null ? 'invoice-setting' : null, loadIssuesInvoices)
  return remembered === null ? { phase, reload, issuesInvoices: value ?? false } : { phase: 'ready', reload, issuesInvoices: remembered }
}

export function useReceiptNoInput(initial: string, onEdit?: () => void) {
  const [value, setValue] = useState(initial)
  const [focused, setFocused] = useState(false)
  const { issuesInvoices } = useInvoiceSetting()
  return {
    value,
    setValue,
    normalized: normalizeReceiptNo(value),
    hint: focused ? '' : receiptNoHint(value, issuesInvoices),
    inputProps: {
      maxLength: 30,
      value,
      autoCapitalize: 'characters',
      onChange: (event: { target: { value: string } }) => {
        setValue(event.target.value)
        onEdit?.()
      },
      onFocus: () => setFocused(true),
      onBlur: () => {
        setFocused(false)
        setValue(normalizeReceiptNo(value))
      },
    },
  }
}
