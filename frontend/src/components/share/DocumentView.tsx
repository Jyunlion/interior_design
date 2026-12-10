import { shareDocumentUrl } from '../../api/client.ts'
import type { CaseDocument } from '../../api/types.ts'
import { categoryLabel, formatFileSize } from '../../lib/documents.ts'
import { formatDate } from '../../lib/format.ts'

function DocumentView({ token, document }: { token: string; document: CaseDocument }) {
  const url = shareDocumentUrl(token)
  const isImage = document.contentType.startsWith('image/')
  return (
    <section className="stack">
      <div className="card stack">
        <div className="row">
          <h2>{document.title}</h2>
          <span className="badge">第 {document.version} 版</span>
        </div>
        <span className="muted">
          {categoryLabel(document.category)}・{formatDate(document.createdAt)} 更新・{formatFileSize(document.size)}
        </span>
        {document.note && <p className="pre-wrap">{document.note}</p>}
        <p className="muted">這個連結永遠顯示最新版本；設計師改圖後，重新開啟就是新版。</p>
        <a className="button button--primary button--block" href={url} target="_blank" rel="noreferrer">
          {isImage ? '開啟原圖' : '開啟 PDF'}
        </a>
      </div>
      {isImage && <img className="document-preview" src={url} alt={document.title} />}
    </section>
  )
}

export default DocumentView
