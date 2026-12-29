import { useState } from 'react'
import type { DrawingApprovalView as Approval } from '../../api/types.ts'
import { categoryLabel, formatFileSize } from '../../lib/documents.ts'
import { previousApprovalText } from '../../lib/drawingUpdates.ts'
import { shareUrl } from '../../lib/share.ts'
import { formatDate, formatDateTime } from '../../lib/format.ts'
import SignatureImage from '../SignatureImage.tsx'
import ConfirmForm from './ConfirmForm.tsx'
import NextStep from './NextStep.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'
import { shareSignatureUrl, shareDocumentUrl } from '../../api/shareUrls.ts'

type Props = UpdateProps & { approval: Approval }

function DrawingApprovalView({ token, approval, onUpdated }: Props) {
  const { document, superseded, latestVersion } = approval
  const confirmation = document.approval
  const url = shareDocumentUrl(token)
  const isImage = document.contentType.startsWith('image/')
  const [opened, setOpened] = useState(false)
  const signing = !superseded && !confirmation?.confirmedAt
  const readFirst = signing && !isImage && !opened
  return (
    <section className="stack">
      <div className="card stack">
        <div className="row">
          <h2>{document.title}</h2>
          <span className="badge">第 {document.version} 版</span>
        </div>
        <span className="muted">
          {categoryLabel(document.category)}・{formatDate(document.createdAt)} 上傳・{formatFileSize(document.size)}
        </span>
        {document.note && (
          <p className="pre-wrap">
            {document.version > 1 && <strong>這版改了：</strong>}
            {document.note}
          </p>
        )}
        {document.previousApproval && (
          <div className="row">
            <span className="muted">{previousApprovalText(document.previousApproval)}</span>
            {document.previousApproval.shareToken && (
              <a className="button button--secondary button--small" href={shareUrl(document.previousApproval.shareToken)} target="_blank" rel="noreferrer">
                看上次簽的圖
              </a>
            )}
          </div>
        )}
        {isImage ? (
          <a className="document-preview-link" href={url} target="_blank" rel="noreferrer">
            <img className="document-preview" src={url} alt={`${document.title} 第 ${document.version} 版`} />
            <span className="document-preview-link__zoom">放大看原圖</span>
          </a>
        ) : (
          <a className={`button ${readFirst ? 'button--primary' : 'button--secondary'} button--block`} href={url} target="_blank" rel="noreferrer" onClick={() => setOpened(true)}>
            {signing && opened ? '再看一次 PDF 圖面' : '開啟 PDF 圖面'}
          </a>
        )}
      </div>
      {superseded && (
        <p className="notice notice--warning">這是舊版，設計師已上傳新版（第 {latestVersion} 版），請以設計師傳給您的新連結為準。</p>
      )}
      {confirmation?.confirmedAt ? (
        <>
          <p className="notice">
            {confirmation.confirmedBy} 已於 {formatDateTime(confirmation.confirmedAt)} 確認這一版
          </p>
          {confirmation.signed && <SignatureImage src={shareSignatureUrl(token)} name={confirmation.confirmedBy} />}
          <NextStep />
        </>
      ) : (
        !superseded && (
          <ConfirmForm
            label="我確認這一版圖面"
            hint="簽名後代表您同意依這一版施工。有地方要改就先不要簽，在 LINE 跟設計師說。"
            second={readFirst}
            requireSignature
            onConfirm={(name, signature) => shareApi.confirmShare(token, name, { signature })}
            onUpdated={onUpdated}
          />
        )
      )}
    </section>
  )
}

export default DrawingApprovalView
