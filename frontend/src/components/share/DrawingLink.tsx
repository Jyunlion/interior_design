import { previewTypes } from '../../lib/crewDrawings.ts'
import { shareProgressDocumentUrl } from '../../api/shareUrls.ts'
import DrawingImage from './DrawingImage.tsx'

type Props = { token: string; documentId: number; contentType?: string; title: string }

function DrawingLink({ token, documentId, contentType = '', title }: Props) {
  const url = shareProgressDocumentUrl(token, documentId)
  if (previewTypes.includes(contentType)) {
    return (
      <DrawingImage documentId={documentId} url={url} title={title} className="group__title document-link">
        {title}
      </DrawingImage>
    )
  }
  return (
    <a className="group__title document-link" href={url} target="_blank" rel="noreferrer">
      {title}
    </a>
  )
}

export default DrawingLink
