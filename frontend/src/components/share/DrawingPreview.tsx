import { thumbOf } from '../../api/plans.ts'
import { previewTypes } from '../../lib/crewDrawings.ts'
import { shareProgressDocumentUrl } from '../../api/shareUrls.ts'
import { thumbUrl } from '../../api/fileUrls.ts'
import '../../styles/drawing-thumb.css'

type Props = { token: string; documentId: number; contentType: string; preview?: string; className: string }

function DrawingPreview({ token, documentId, contentType, preview, className }: Props) {
  const url = shareProgressDocumentUrl(token, documentId)
  if (!preview && !previewTypes.includes(contentType)) {
    return (
      <span className={`${className} ${className}--file`} aria-hidden="true">
        {contentType === 'application/pdf' ? 'PDF' : '圖'}
      </span>
    )
  }
  return <img className={className} src={preview ? thumbOf(url, preview) : thumbUrl(url)} alt="" loading="lazy" />
}

export default DrawingPreview
