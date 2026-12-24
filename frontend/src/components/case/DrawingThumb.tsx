import { documentFileUrl } from '../../api/client.ts'
import { thumbOf } from '../../api/plans.ts'
import type { CaseDocument } from '../../api/types.ts'

function DrawingThumb({ document }: { document: CaseDocument }) {
  const url = documentFileUrl(document.id)
  return (
    <a className="drawing-thumb" href={url} target="_blank" rel="noreferrer" aria-hidden="true" tabIndex={-1}>
      {document.preview ? <img src={thumbOf(url, document.preview)} alt="" loading="lazy" /> : <span>PDF</span>}
    </a>
  )
}

export default DrawingThumb
