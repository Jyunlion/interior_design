import { api, shareProgressDocumentUrl, thumbUrl } from '../../api/client.ts'
import type { DrawingVersionRef, SharedPlan, ShareCrew, ShareDrawingUpdate } from '../../api/types.ts'
import { previewTypes } from '../../lib/crewDrawings.ts'
import { seenButtonLabel } from '../../lib/drawingUpdates.ts'
import { formatDate } from '../../lib/format.ts'
import ConfirmForm from './ConfirmForm.tsx'
import SharedPlanButton from './SharedPlanButton.tsx'
import type { UpdateProps } from './updateProps.ts'
import '../../styles/drawing-updates.css'

type VersionProps = { token: string; title: string; version: DrawingVersionRef; current?: boolean }

function VersionTile({ token, title, version, current = false }: VersionProps) {
  const url = shareProgressDocumentUrl(token, version.documentId)
  const label = `${current ? '新版' : '舊版'}・第 ${version.version} 版`
  return (
    <a className={`drawing-version${current ? ' drawing-version--current' : ''}`} href={url} target="_blank" rel="noreferrer" aria-label={`打開${title}${label}`}>
      {previewTypes.includes(version.contentType) ? (
        <img className="drawing-version__preview" src={thumbUrl(url)} alt="" loading="lazy" />
      ) : (
        <span className="drawing-version__preview drawing-version__preview--file" aria-hidden="true">
          {version.contentType === 'application/pdf' ? 'PDF' : '圖'}
        </span>
      )}
      <span className="drawing-version__label">{label}</span>
      <span className="muted">{current ? '照這張做' : '不要再用'}</span>
    </a>
  )
}

function DrawingUpdate({ token, update, plans, main, onUpdated }: UpdateProps & { update: ShareDrawingUpdate; plans?: SharedPlan[]; main: boolean }) {
  const titleId = `drawing-update-${update.documentId}`
  return (
    <section className="drawing-update" aria-labelledby={titleId}>
      <h2 id={titleId} className="drawing-update__title">
        圖面更新了：{update.title}
      </h2>
      <ul className="drawing-update__changes">
        {update.changes.map((change) => (
          <li key={change.version}>
            <span className="muted">
              {formatDate(change.updatedAt)}・第 {change.version} 版改了
            </span>
            <span className="drawing-update__note">{change.note || '設計師沒有寫改了什麼，請對照新舊兩張圖。'}</span>
          </li>
        ))}
      </ul>
      <div className="drawing-update__versions">
        <VersionTile token={token} title={update.title} version={update} current />
        {update.previous && <VersionTile token={token} title={update.title} version={update.previous} />}
      </div>
      <SharedPlanButton token={token} drawing={{ id: update.documentId, title: update.title, version: update.version }} plans={plans} />
      <ConfirmForm
        label={seenButtonLabel}
        compactName
        second={!main}
        hint="手機裡存的舊圖請不要再照著做。按下後設計師會知道你看過這一版。"
        onConfirm={(name) => api.confirmDrawingView(token, { name, documentId: update.documentId })}
        onUpdated={onUpdated}
      />
    </section>
  )
}

function CrewDrawingUpdates({ token, crew, main = true, onUpdated }: UpdateProps & { crew: Pick<ShareCrew, 'drawingUpdates' | 'plans'>; main?: boolean }) {
  return (crew.drawingUpdates ?? []).map((update) => <DrawingUpdate key={update.documentId} token={token} update={update} plans={crew.plans} main={main} onUpdated={onUpdated} />)
}

export default CrewDrawingUpdates
