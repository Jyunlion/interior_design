import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { forgetIssuesInvoices, isUniformInvoice, parseInputInvoiceNo, normalizeReceiptNo, receiptNoHint, uniformInvoiceHint, useReceiptNoInput } from './receiptNo.ts'

describe('parseInputInvoiceNo', () => {
  it('normalizes uniform invoice numbers and rejects anything else', () => {
    expect(parseInputInvoiceNo('')).toBe('')
    expect(parseInputInvoiceNo('  ')).toBe('')
    expect(parseInputInvoiceNo(' ab 1234-5678 ')).toBe('AB-12345678')
    expect(parseInputInvoiceNo('ＡＢ－１２３４５６７８')).toBe('AB-12345678')
    expect(parseInputInvoiceNo('AB-1234567')).toBeNull()
    expect(parseInputInvoiceNo('AB-123456789')).toBeNull()
    expect(parseInputInvoiceNo('A1-12345678')).toBeNull()
    expect(parseInputInvoiceNo('收據 0012')).toBeNull()
  })
})

describe('normalizeReceiptNo', () => {
  it('writes uniform invoice numbers as uppercase letters, a hyphen and 8 digits', () => {
    expect(normalizeReceiptNo('ab12345678')).toBe('AB-12345678')
    expect(normalizeReceiptNo(' Ab-12345678 ')).toBe('AB-12345678')
    expect(normalizeReceiptNo('ab 12345678')).toBe('AB-12345678')
    expect(normalizeReceiptNo('ab－12345678')).toBe('AB-12345678')
    expect(normalizeReceiptNo('ab　12345678')).toBe('AB-12345678')
  })

  it('keeps other receipt numbers as typed apart from trimming', () => {
    expect(normalizeReceiptNo(' 收據 0012 ')).toBe('收據 0012')
    expect(normalizeReceiptNo('ab1234567')).toBe('ab1234567')
    expect(normalizeReceiptNo('abc12345678')).toBe('abc12345678')
    expect(normalizeReceiptNo('AB-12345678, CD-1')).toBe('AB-12345678, CD-1')
  })
})

describe('receiptNoHint', () => {
  it('hints only when the studio issues invoices and a non-empty value is not a uniform invoice', () => {
    expect(isUniformInvoice('ab12345678')).toBe(true)
    expect(receiptNoHint('R-001', true)).toBe(uniformInvoiceHint)
    expect(receiptNoHint('R-001', false)).toBe('')
    expect(receiptNoHint('  ', true)).toBe('')
    expect(receiptNoHint('ab 12345678', true)).toBe('')
  })
})

describe('useReceiptNoInput', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    forgetIssuesInvoices()
  })

  it('loads the invoice setting once for many fields and hints at a saved receipt that is not a uniform invoice', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ issuesInvoices: true }), { headers: { 'Content-Type': 'application/json' } })))
    vi.stubGlobal('fetch', fetchMock)
    const first = renderHook(() => useReceiptNoInput('R-001'))
    const second = renderHook(() => useReceiptNoInput('AB-12345678'))
    await waitFor(() => expect(first.result.current.hint).toBe(uniformInvoiceHint))
    expect(second.result.current.hint).toBe('')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
