import { useState } from 'react'
import type { Case, CaseDocument } from '../../api/types.ts'
import { categoryLabel, documentMessage, type DocumentGroup } from '../../lib/documents.ts'
import { drawingAnchor } from '../../lib/drawingUpdates.ts'
import { formatNearDate } from '../../lib/format.ts'
import { useDrawingApproval } from '../../lib/useDrawingApproval.ts'
import ClampedNote from '../ClampedNote.tsx'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import ApprovalState from './ApprovalState.tsx'
import VersionList from './VersionList.tsx'
import { designApi } from '../../api/design.ts'
import { documentFileUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'
import type { FindOpen } from '../../lib/useLinkOpens.ts'

type Props = {
  caseData: Case
  file: DocumentGroup
  findOpen: FindOpen
  onChanged: () => void
  onNewVersion: () => void
  onDelete: (document: CaseDocument) => Promise<void>
}

function FileRow({ caseData, file: { latest, older }, findOpen, onChanged, onNewVersion, onDelete }: Props) {
  const [linkToken, setLinkToken] = useState('')
  const [showVersions, setShowVersions] = useState(false)
  const [resending, setResending] = useState(false)
  const [error, setError] = useState('')
  const approval = useDrawingApproval(caseData, latest, onChanged)
  const { stage } = approval

  async function openLink() {
    try {
      setLinkToken((await designApi.documentLink(latest.id)).token)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const { menu } = useRowMenu({
    subject: latest.title,
    bare: true,
    actions: [
      { label: '上傳新版本', onSelect: onNewVersion },
      ...(stage === 'none' ? [{ label: '請業主確認這一版', onSelect: () => void approval.request() }] : []),
      ...(linkToken ? [] : [{ label: '傳檔案連結', onSelect: () => void openLink() }]),
      ...((stage === 'waiting' || stage === 'late') && approval.token && !resending ? [{ label: '再傳確認連結', onSelect: () => setResending(true) }] : []),
      ...(showVersions ? [] : [{ label: older.length > 0 ? `舊版本（${older.length}）與刪除` : '刪除…', onSelect: () => setShowVersions(true) }]),
    ],
  })

  return (
    <li id={drawingAnchor(latest.groupId)} className="group__item">
      <div className="drawing-row">
        <div className="drawing-row__text">
          <a className="group__title document-link" href={documentFileUrl(latest.id)} target="_blank" rel="noreferrer">
            {latest.title}
          </a>
          <span className="muted">
            {categoryLabel(latest.category)}・<span>第 {latest.version} 版</span>・{formatNearDate(latest.createdAt)}・{latest.clientVisible ? '業主看得到' : '僅自己'}
          </span>
        </div>
        {menu}
      </div>
      {latest.note && <ClampedNote text={latest.note} about={latest.title} />}
      <ErrorText message={error || (stage === 'none' ? approval.error : '')} />
      {linkToken && <ShareActions reveal token={linkToken} title="檔案連結：只能看圖，傳給師傅或業主" lineLabel="LINE 傳檔案連結" message={documentMessage(caseData, latest)} onClose={() => setLinkToken('')} />}
      {stage !== 'none' && <ApprovalState latest={latest} older={older} approval={approval} findOpen={findOpen} resending={resending} onResent={() => setResending(false)} />}
      {showVersions && <VersionList versions={[latest, ...older]} onDelete={onDelete} onClose={() => setShowVersions(false)} />}
    </li>
  )
}

export default FileRow
