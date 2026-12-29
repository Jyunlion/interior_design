import type { ReactNode } from 'react'

function CaseCell({ caseName, detail, children }: { caseName: string; detail: string; children?: ReactNode }) {
  return (
    <td className="report-table__what">
      {caseName}
      <span className="report-table__joint">・</span>
      <span className="report-table__detail">{detail}</span>
      {children}
    </td>
  )
}

export default CaseCell
