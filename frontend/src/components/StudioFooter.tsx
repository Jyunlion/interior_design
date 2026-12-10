import type { Studio } from '../api/types.ts'

function StudioFooter({ studio }: { studio: Studio }) {
  const contacts = [
    studio.phone && `電話 ${studio.phone}`,
    studio.lineId && `LINE ID ${studio.lineId}`,
    studio.taxId && `統編 ${studio.taxId}`,
  ].filter(Boolean)
  return (
    <footer className="studio-footer" aria-label="設計師聯絡資料">
      {studio.name && <strong>{studio.name}</strong>}
      {contacts.length > 0 && <span>{contacts.join('｜')}</span>}
      {studio.address && <span>{studio.address}</span>}
    </footer>
  )
}

export default StudioFooter
