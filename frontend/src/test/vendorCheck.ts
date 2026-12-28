import type { VendorLine, VendorStatement } from '../api/types.ts'

export function lineOf(expenseId: number, amount: number, more: Partial<VendorLine> = {}): VendorLine {
  return { expenseId, caseId: 1, caseName: '林宅', site: '林宅', payee: '大同磁磚', trade: '泥作', item: '拋光磚', amount, spentOn: '2026-12-03', paidOn: '', expectedPayOn: '', fromOrder: false, ticked: false, vendorAmount: null, ...more }
}

export function statementOf(more: Partial<VendorStatement> = {}): VendorStatement {
  return { today: '2026-12-26', month: '2026-12', vendor: '大同磁磚', names: ['大同磁磚'], bankAccount: null, total: null, asks: [], lines: [], orders: [], paid: [], ...more }
}
