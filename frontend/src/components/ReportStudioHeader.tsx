import type { Studio } from '../api/types.ts'

function ReportStudioHeader({ studio }: { studio: Studio }) {
  const contact = [studio.phone && `電話 ${studio.phone}`, studio.taxId && `統編 ${studio.taxId}`].filter(Boolean).join('　')
  return (
    <div className="report__studio">
      <strong>{studio.name || '設計工作室'}</strong>
      {contact && <span>{contact}</span>}
      {studio.address && <span>{studio.address}</span>}
    </div>
  )
}

export default ReportStudioHeader
