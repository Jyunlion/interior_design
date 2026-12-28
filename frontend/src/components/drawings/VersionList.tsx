import type { CaseDocument } from '../../api/types.ts'
import { formatNearDate } from '../../lib/format.ts'
import ProposalDelete from '../ProposalDelete.tsx'
import { documentFileUrl } from '../../api/fileUrls.ts'

type Props = { versions: CaseDocument[]; onDelete: (document: CaseDocument) => Promise<void>; onClose: () => void }

function VersionList({ versions, onDelete, onClose }: Props) {
  return (
    <section className="stack" aria-label={`${versions[0].title}的版本`}>
      <ul className="group">
        {versions.map((version, index) => (
          <li key={version.id} className="group__item">
            <div className="row">
              <a className="document-link" href={documentFileUrl(version.id)} target="_blank" rel="noreferrer">
                第 {version.version} 版・{formatNearDate(version.createdAt)}
              </a>
              {version.approval?.confirmedAt ? (
                <span className="muted">業主已確認</span>
              ) : (
                <ProposalDelete
                  label={`${version.title} 第 ${version.version} 版`}
                  action="刪除"
                  actionLabel={`刪除 ${version.title} 第 ${version.version} 版`}
                  consequence="傳過的檔案連結會打不開。"
                  onDelete={() => onDelete(version)}
                />
              )}
            </div>
            {version.note && index > 0 && <span className="muted pre-wrap">{version.note}</span>}
          </li>
        ))}
      </ul>
      <button type="button" className="button button--quiet button--small" onClick={onClose}>
        收起版本
      </button>
    </section>
  )
}

export default VersionList
