import { useState } from 'react'
import type { DrawingApprovalView as Approval, ShareQuestions } from '../../api/types.ts'
import { categoryLabel, formatFileSize } from '../../lib/documents.ts'
import { previousApprovalText } from '../../lib/drawingUpdates.ts'
import { shareUrl } from '../../lib/share.ts'
import { formatDate, formatDateTime } from '../../lib/format.ts'
import { aboutDrawing } from '../../lib/questionWords.ts'
import { useOpenedDrawing } from '../../lib/openedDrawings.ts'
import ErrorText from '../ErrorText.tsx'
import SignatureImage from '../SignatureImage.tsx'
import DrawingImage from './DrawingImage.tsx'
import ConfirmForm from './ConfirmForm.tsx'
import NextStep from './NextStep.tsx'
import AskOrTell from './AskOrTell.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'
import { shareSignatureUrl, shareDocumentUrl } from '../../api/shareUrls.ts'

type Props = UpdateProps & { approval: Approval; questions?: ShareQuestions }

function DrawingApprovalView({ token, approval, questions, onUpdated }: Props) {
  const { document, superseded, latestVersion } = approval
  const confirmation = document.approval
  const url = shareDocumentUrl(token)
  const isImage = document.contentType.startsWith('image/')
  const [opened, markOpened] = useOpenedDrawing(document.id)
  const [failed, setFailed] = useState(false)
  const signing = !superseded && !confirmation?.confirmedAt
  const unseen = signing && (isImage ? failed : !opened)
  const readFirst = unseen && !isImage

  async function checkOpened() {
    const readable = await shareApi.canOpenDocument(token)
    setFailed(!readable)
    if (readable) {
      markOpened()
    }
  }

  function openLink(text: string, tone: 'primary' | 'secondary') {
    return (
      <a className={`button button--${tone} button--block`} href={url} target="_blank" rel="noreferrer" onClick={() => void checkOpened()}>
        {text}
      </a>
    )
  }

  return (
    <section className="stack">
      <div className="card stack">
        <div className="row">
          <h2>{document.title}</h2>
          <span className="badge">第 {document.version} 版</span>
        </div>
        <div className="row">
          <span className="muted">
            {categoryLabel(document.category)}・{formatDate(document.createdAt)} 上傳・{formatFileSize(document.size)}
          </span>
          {signing && <span className={`badge ${unseen ? 'badge--attention' : 'badge--confirmed'}`}>{unseen ? '還沒看' : '✓ 看過了'}</span>}
        </div>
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
          <DrawingImage documentId={document.id} url={url} title={`${document.title} 第 ${document.version} 版`} className="document-preview-link">
            <img className="document-preview" src={url} alt={`${document.title} 第 ${document.version} 版`} onError={() => setFailed(true)} />
            <span className="document-preview-link__zoom">放大看</span>
          </DrawingImage>
        ) : (
          openLink(signing && opened ? '再看一次 PDF 圖面' : '開啟 PDF 圖面', readFirst ? 'primary' : 'secondary')
        )}
        {failed && <ErrorText message="圖面打不開。請再試一次，還是不行就跟設計師說。" />}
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
            hint="簽名後代表您同意依這一版施工。"
            second={readFirst}
            requireSignature
            askFirst={
              unseen
                ? (signAnyway) => (
                    <div className="notice notice--warning stack" role="alert">
                      <strong>「{document.title}」還沒看過</strong>
                      {openLink('先看圖', 'primary')}
                      {signAnyway}
                    </div>
                  )
                : undefined
            }
            onConfirm={(name, signature) => shareApi.confirmShare(token, name, { signature })}
            onUpdated={onUpdated}
          />
        )
      )}
      <AskOrTell token={token} questions={questions} words={aboutDrawing} open={signing} about={`「${document.title}」第 ${document.version} 版`} onUpdated={onUpdated} />
    </section>
  )
}

export default DrawingApprovalView
