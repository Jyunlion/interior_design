import type { ReactNode } from 'react'
import { shareProgressDocumentUrl, sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { AgreedDesign as Agreed, AgreedDocument, AgreedSelection, AgreedSpace } from '../../api/types.ts'
import { formatDate } from '../../lib/format.ts'
import CabinetSpec from '../CabinetSpec.tsx'
import OutletLineText from './OutletLineText.tsx'
import '../../styles/final-design.css'

function Lines<T>({ title, lines, children }: { title?: string; lines: T[]; children: (line: T) => ReactNode }) {
  if (lines.length === 0) {
    return null
  }
  return (
    <>
      {title && <h3>{title}</h3>}
      <ul className="group">
        {lines.map((line, index) => (
          <li key={index} className="group__item">
            {children(line)}
          </li>
        ))}
      </ul>
    </>
  )
}

function ClientNote({ text }: { text: string }) {
  return text ? <span className="muted pre-wrap">您的備註：{text}</span> : null
}

function SelectionLine({ token, selection }: { token: string; selection: AgreedSelection }) {
  return (
    <>
      <span className="group__title">{selection.item}</span>
      <span>{selection.spec}</span>
      {selection.note && <span className="muted pre-wrap">{selection.note}</span>}
      {selection.priceOpen && <span className="text-warning">價差還沒簽認</span>}
      {selection.reopened && <span className="text-warning">有新的選項等您挑，這是上次選的</span>}
      {selection.photoIds.length > 0 && (
        <div className="photo-grid">
          {selection.photoIds.map((id) => (
            <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(sharePhotoUrl(token, id))} alt={`${selection.item} 樣品照片`} />
            </a>
          ))}
        </div>
      )}
    </>
  )
}

function SpaceSection({ token, space }: { token: string; space: AgreedSpace }) {
  return (
    <section className="agreed-space" aria-label={space.space}>
      <h2>{space.space}</h2>
      <Lines title="選材" lines={space.selections}>
        {(selection) => <SelectionLine token={token} selection={selection} />}
      </Lines>
      <Lines title="櫃體" lines={space.cabinets}>
        {(cabinet) => (
          <>
            <CabinetSpec cabinet={cabinet} />
            {cabinet.note && <span className="muted pre-wrap">備註：{cabinet.note}</span>}
            <ClientNote text={cabinet.clientNote} />
          </>
        )}
      </Lines>
      <Lines title="開關插座" lines={space.outlets}>
        {(outlet) => (
          <>
            <OutletLineText line={outlet} />
            <ClientNote text={outlet.clientNote} />
          </>
        )}
      </Lines>
    </section>
  )
}

function documentTitle({ title, version }: AgreedDocument): string {
  return version ? `${title} 第 ${version} 版` : title
}

function DocumentLine({ token, document }: { token: string; document: AgreedDocument }) {
  const title = documentTitle(document)
  return (
    <>
      {document.documentId ? (
        <a className="group__title document-link" href={shareProgressDocumentUrl(token, document.documentId)} target="_blank" rel="noreferrer">
          {title}
        </a>
      ) : (
        <span className="group__title">{title}</span>
      )}
      <span className="muted">
        {document.by} {formatDate(document.at)} {document.kind === 'drawings' || document.kind === 'change_orders' ? '簽名' : '確認'}
      </span>
      {document.asked && <span className="text-warning">您已請設計師修改，這裡是上次確認的內容</span>}
      {document.reopened && !document.asked && <span className="text-warning">有新的一版等您確認，這裡是上次確認的內容</span>}
    </>
  )
}

function AgreedDesign({ token, agreed }: { token: string; agreed: Agreed }) {
  if (agreed.spaces.length + agreed.sizes.length + agreed.documents.length === 0) {
    return <p className="empty">還沒有您確認過的內容。</p>
  }
  return (
    <>
      <p className="hint">這裡只列您確認過的內容，金額以報價單和變更單為準。</p>
      {agreed.spaces.map((space) => (
        <SpaceSection key={space.space} token={token} space={space} />
      ))}
      {agreed.sizes.length > 0 && (
        <section className="agreed-space">
          <h2>家電與家具尺寸</h2>
          <Lines lines={agreed.sizes}>
            {(item) => (
              <>
                <span className="group__title">
                  {item.name}
                  {item.quantity > 1 && ` ×${item.quantity}`}
                </span>
                <span>{item.size}</span>
              </>
            )}
          </Lines>
        </section>
      )}
      {agreed.documents.length > 0 && (
        <section className="agreed-space">
          <h2>確認過的文件</h2>
          <Lines lines={agreed.documents}>
            {(document) => <DocumentLine token={token} document={document} />}
          </Lines>
        </section>
      )}
    </>
  )
}

export default AgreedDesign
