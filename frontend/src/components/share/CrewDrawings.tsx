import type { ShareCrew } from '../../api/types.ts'
import { drawingsForCrew } from '../../lib/crewDrawings.ts'
import DocumentList from './DocumentList.tsx'
import ShareFold from './ShareFold.tsx'
import '../../styles/crew-drawings.css'

function CrewDrawings({ token, crew }: { token: string; crew: Pick<ShareCrew, 'drawings' | 'trade' | 'doneAt'> }) {
  if (crew.drawings.length === 0) {
    return <p className="hint">設計師還沒放上施工圖，需要的話請直接 LINE 詢問。</p>
  }
  const { own, untagged, others } = drawingsForCrew(crew.drawings, crew.trade)
  return (
    <ShareFold id="crew-drawings-title" title="施工圖（最新版）" meta={`${crew.drawings.length} 份`} defaultOpen={own.length > 0 && !crew.doneAt}>
      {own.length > 0 && <h3 className="crew-drawings__heading">你要看的</h3>}
      <DocumentList token={token} documents={own} heading="" />
      {own.length > 0 && untagged.length > 0 && <h3 className="crew-drawings__heading">其他施工圖</h3>}
      <DocumentList token={token} documents={untagged} heading="" />
      {others.length > 0 && (
        <details className="crew-drawings__others">
          <summary>其他工種的圖（{others.length} 份）</summary>
          <DocumentList token={token} documents={others} heading="" showTrades />
        </details>
      )}
    </ShareFold>
  )
}

export default CrewDrawings
