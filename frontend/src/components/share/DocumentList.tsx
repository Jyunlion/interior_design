import type { CaseDocument, SharedPlan } from '../../api/types.ts'
import { categoryLabel } from '../../lib/documents.ts'
import { previousApprovalText } from '../../lib/drawingUpdates.ts'
import { formatDate } from '../../lib/format.ts'
import DrawingPreview from './DrawingPreview.tsx'
import SharedPlanButton from './SharedPlanButton.tsx'
import { shareProgressDocumentUrl } from '../../api/shareUrls.ts'

type Props = { token: string; documents: CaseDocument[]; heading?: string; showTrades?: boolean; thumbs?: boolean; revisions?: 'none' | 'note' | 'approval'; plans?: SharedPlan[] }

function DocumentList({ token, documents, heading = '圖面與合約', showTrades = false, thumbs = false, revisions = 'none', plans }: Props) {
  if (documents.length === 0) {
    return null
  }
  return (
    <>
      {heading && <h2>{heading}</h2>}
      <ul className="group">
        {documents.map((document) => (
          <li key={document.id} className={`group__item${thumbs ? ' drawing-with-thumb' : ''}`}>
            {thumbs && <DrawingPreview token={token} documentId={document.id} contentType={document.contentType} preview={document.preview} className="own-drawing__preview" />}
            <div className="row">
              <a className="group__title document-link" href={shareProgressDocumentUrl(token, document.id)} target="_blank" rel="noreferrer">
                {document.title}
              </a>
              <span className="muted">
                {categoryLabel(document.category)}・第 {document.version} 版
              </span>
            </div>
            <span className="muted">
              {showTrades && document.trades && `給${document.trades.join('、')}・`}
              {formatDate(document.createdAt)} 更新
            </span>
            {revisions !== 'none' && document.version > 1 && document.note && <span className="pre-wrap">這版改了：{document.note}</span>}
            {revisions === 'approval' && document.previousApproval && <span className="muted">{previousApprovalText(document.previousApproval)}</span>}
            <SharedPlanButton token={token} drawing={document} plans={plans} />
          </li>
        ))}
      </ul>
    </>
  )
}

export default DocumentList
