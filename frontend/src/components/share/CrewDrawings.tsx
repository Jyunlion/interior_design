import { shareProgressDocumentUrl, thumbUrl } from '../../api/client.ts'
import type { CaseDocument, ShareCrew } from '../../api/types.ts'
import { drawingsForCrew } from '../../lib/crewDrawings.ts'
import { formatDate } from '../../lib/format.ts'
import DocumentList from './DocumentList.tsx'
import ShareFold from './ShareFold.tsx'
import '../../styles/crew-drawings.css'

type Props = { token: string; crew: Pick<ShareCrew, 'drawings' | 'trade' | 'doneAt'> }

const previewTypes = ['image/jpeg', 'image/png', 'image/webp']

function OwnDrawing({ token, drawing }: { token: string; drawing: CaseDocument }) {
  const url = shareProgressDocumentUrl(token, drawing.id)
  return (
    <li>
      <a className="own-drawing" href={url} target="_blank" rel="noreferrer">
        {previewTypes.includes(drawing.contentType) ? (
          <img className="own-drawing__preview" src={thumbUrl(url)} alt="" loading="lazy" />
        ) : (
          <span className="own-drawing__preview own-drawing__preview--file" aria-hidden="true">
            {drawing.contentType === 'application/pdf' ? 'PDF' : '圖'}
          </span>
        )}
        <span className="own-drawing__text">
          <span className="own-drawing__title">{drawing.title}</span>
          <span className="muted">
            第 {drawing.version} 版・{formatDate(drawing.createdAt)} 更新
          </span>
        </span>
        <span className="own-drawing__open" aria-hidden="true">
          ›
        </span>
      </a>
    </li>
  )
}

export function OwnDrawings({ token, crew }: Props) {
  const { own } = drawingsForCrew(crew.drawings, crew.trade)
  if (own.length === 0 || crew.doneAt) {
    return null
  }
  return (
    <section className="own-drawings" aria-labelledby="own-drawings-title">
      <h2 id="own-drawings-title" className="own-drawings__heading">
        你要看的施工圖
      </h2>
      <ul className="group">
        {own.map((drawing) => (
          <OwnDrawing key={drawing.id} token={token} drawing={drawing} />
        ))}
      </ul>
    </section>
  )
}

function CrewDrawings({ token, crew }: Props) {
  if (crew.drawings.length === 0) {
    return <p className="hint">設計師還沒放上施工圖，需要的話請直接 LINE 詢問。</p>
  }
  const { own, untagged, others } = drawingsForCrew(crew.drawings, crew.trade)
  const shownAbove = own.length > 0 && !crew.doneAt
  const listed = crew.drawings.length - (shownAbove ? own.length : 0)
  if (listed === 0) {
    return null
  }
  return (
    <ShareFold id="crew-drawings-title" title={shownAbove ? '其他施工圖（最新版）' : '施工圖（最新版）'} meta={`${listed} 份`}>
      {!shownAbove && own.length > 0 && (
        <>
          <h3 className="crew-drawings__heading">你要看的</h3>
          <DocumentList token={token} documents={own} heading="" />
          {untagged.length > 0 && <h3 className="crew-drawings__heading">其他施工圖</h3>}
        </>
      )}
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
