import type { ShareView } from '../../api/types.ts'
import DocumentLink from './DocumentLink.tsx'

type Props = { version: number; revision: NonNullable<ShareView['quoteRevision']> }

function QuoteRevisionNotice({ version, revision: { latestVersion, latestSigned, latestToken } }: Props) {
  if (!latestVersion) {
    return (
      <p className="notice notice--warning">
        設計師正在修改這份報價，先不用簽。改好後，從這個連結就能看到第 {version + 1} 版。
      </p>
    )
  }
  return (
    <div className="notice notice--warning stack">
      <p>{latestSigned ? `這是舊版，您已確認第 ${latestVersion} 版。` : `這是舊版，設計師已傳第 ${latestVersion} 版，請看新版再簽。`}</p>
      {latestToken && (
        <DocumentLink className="button button--primary button--block no-print" token={latestToken}>
          看第 {latestVersion} 版
        </DocumentLink>
      )}
    </div>
  )
}

export default QuoteRevisionNotice
