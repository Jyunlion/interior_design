import { useState } from 'react'
import type { Studio } from '../api/types.ts'
import { copyText } from '../lib/share.ts'

function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}

function StudioLineId({ lineId }: { lineId: string }) {
  const [result, setResult] = useState<'idle' | 'copied' | 'failed'>('idle')
  const action = result === 'copied' ? '已複製' : '複製'
  return (
    <span className="studio-footer__line">
      <span>
        LINE ID <span className="studio-footer__id">{lineId}</span>
      </span>
      <button
        type="button"
        className="button button--secondary button--small no-print"
        aria-label={`${action} LINE ID ${lineId}`}
        onClick={async () => setResult((await copyText(lineId)) ? 'copied' : 'failed')}
      >
        {action}
      </button>
      {result === 'copied' && <span role="status">到 LINE「加入好友」搜尋 ID 貼上即可</span>}
      {result === 'failed' && <span role="status">無法自動複製，請長按 ID 複製</span>}
    </span>
  )
}

function StudioFooter({ studio }: { studio: Studio }) {
  return (
    <footer className="studio-footer" aria-label="設計師聯絡資料">
      {studio.name && <strong>{studio.name}</strong>}
      {studio.phone && (
        <span>
          電話 <a href={telHref(studio.phone)}>{studio.phone}</a>
        </span>
      )}
      {studio.lineId && <StudioLineId lineId={studio.lineId} />}
      {studio.taxId && <span>統編 {studio.taxId}</span>}
      {studio.address && <span>{studio.address}</span>}
    </footer>
  )
}

export default StudioFooter
