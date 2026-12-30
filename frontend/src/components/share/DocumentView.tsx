import type { CaseDocument } from '../../api/types.ts'
import { categoryLabel, formatFileSize } from '../../lib/documents.ts'
import { formatDate } from '../../lib/format.ts'
import DrawingImage from './DrawingImage.tsx'
import { shareDocumentUrl } from '../../api/shareUrls.ts'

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
        <p className="muted">這個連結永遠顯示最新版。</p>
        {!isImage && (
          <a className="button button--primary button--block" href={url} target="_blank" rel="noreferrer">
            開啟 PDF
          </a>
        )}
      </div>
      {isImage && (
        <DrawingImage documentId={document.id} url={url} title={document.title} className="document-preview-link">
          <img className="document-preview" src={url} alt={document.title} />
          <span className="document-preview-link__zoom">放大看</span>
        </DrawingImage>
      )}
    </section>
  )
}

export default DocumentView
