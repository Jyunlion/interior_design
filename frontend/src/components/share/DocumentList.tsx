import { shareProgressDocumentUrl } from '../../api/client.ts'
import type { CaseDocument } from '../../api/types.ts'
import { categoryLabel } from '../../lib/documents.ts'
import { formatDate } from '../../lib/format.ts'

function DocumentList({ token, documents, heading = '圖面與合約', showTrades = false }: { token: string; documents: CaseDocument[]; heading?: string; showTrades?: boolean }) {
  if (documents.length === 0) {
    return null
  }
  return (
    <>
      {heading && <h2>{heading}</h2>}
      <ul className="group">
        {documents.map((document) => (
          <li key={document.id} className="group__item">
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
          </li>
        ))}
      </ul>
    </>
  )
}

export default DocumentList
