import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { AgreedDesign as Agreed, AgreedDocument, AgreedSelection, AgreedSpace } from '../../api/types.ts'
import { type OpenPart, settledDesign, spaceSummary } from '../../lib/agreedDesign.ts'
import { leftOpenText } from '../../lib/leftOpen.ts'
import { formatDate } from '../../lib/format.ts'
import { useSectionHash } from '../../lib/useSectionHash.ts'
import CabinetSpec from '../CabinetSpec.tsx'
import DocumentLink from './DocumentLink.tsx'
import DoorLineText from './DoorLineText.tsx'
import AirconLineText from './AirconLineText.tsx'
import LightLineText from './LightLineText.tsx'
import OutletLineText from './OutletLineText.tsx'
import { cabinetTexts } from '../../lib/plainTerms.ts'
import PlainTerms from './PlainTerms.tsx'
import ShareFold from './ShareFold.tsx'
import '../../styles/final-design.css'
import { shareProgressDocumentUrl, sharePhotoUrl } from '../../api/shareUrls.ts'
import { thumbUrl } from '../../api/fileUrls.ts'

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
      {selection.inPerson && <span className="muted">見面時選的，設計師記下</span>}
      {selection.changing && <span>您正在考慮換款，選好之前照這個。</span>}
      {selection.surfaces && <span className="muted">用在：{selection.surfaces.join('、')}</span>}
      {selection.note && <span className="muted pre-wrap">{selection.note}</span>}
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

function SpaceSection({ id, token, space, open }: { id: string; token: string; space: AgreedSpace; open: boolean }) {
  return (
    <ShareFold id={id} title={space.space} meta={spaceSummary(space)} className="agreed-space" defaultOpen={open}>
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
      <Lines title="室內門" lines={space.doors}>
        {(door) => (
          <>
            <DoorLineText line={door} />
            <ClientNote text={door.clientNote} />
          </>
        )}
      </Lines>
      <Lines title="冷氣" lines={space.aircons}>
        {(aircon) => (
          <>
            <AirconLineText line={aircon} />
            <ClientNote text={aircon.clientNote} />
          </>
        )}
      </Lines>
      <Lines title="燈具" lines={space.lights}>
        {(light) => (
          <>
            <LightLineText line={light} />
            <ClientNote text={light.clientNote} />
          </>
        )}
      </Lines>
      <Lines title="開關插座" lines={space.outlets}>
        {(outlet) => (
          <>
            <OutletLineText line={outlet} settled />
            <ClientNote text={outlet.clientNote} />
          </>
        )}
      </Lines>
    </ShareFold>
  )
}

function documentTitle({ title, version }: AgreedDocument): string {
  return version ? `${title} 第 ${version} 版` : title
}

function agreedWord({ kind }: AgreedDocument): string {
  if (kind === 'proposal') {
    return '選定'
  }
  return kind === 'drawings' || kind === 'change_orders' ? '簽名' : '確認'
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
      {document.detail && <span>{document.detail}</span>}
      <span className="muted">
        {document.by} {formatDate(document.at)} {agreedWord(document)}
      </span>
      {document.undecided && <span className="text-warning">{leftOpenText(document.undecided)}，列在上面「還沒定案」</span>}
    </>
  )
}

function OpenPartBody({ part, linked }: { part: OpenPart; linked: boolean }) {
  return (
    <>
      <span className="group__main">
        <span className="group__title">{part.title}</span>
        {part.names && <span>{part.names}</span>}
        {part.note && <span className="muted">{part.note}</span>}
      </span>
      {linked && (
        <span className="chevron no-print" aria-hidden="true">
          ›
        </span>
      )}
    </>
  )
}

function OpenPartRow({ token, part }: { token: string; part: OpenPart }) {
  if (part.token) {
    return (
      <DocumentLink className="group__link" token={part.token}>
        <OpenPartBody part={part} linked />
      </DocumentLink>
    )
  }
  if (part.onProgress) {
    return (
      <Link className="group__link" to={`/s/${token}`}>
        <OpenPartBody part={part} linked />
      </Link>
    )
  }
  return (
    <div className="group__link">
      <OpenPartBody part={part} linked={false} />
    </div>
  )
}

const shownOpenParts = 3

function OpenParts({ token, open }: { token: string; open: OpenPart[] }) {
  if (open.length === 0) {
    return null
  }
  return (
    <ShareFold id="agreed-open-title" title="還沒定案的" meta={`${open.length} 件`} className="agreed-open" defaultOpen={open.length <= shownOpenParts}>
      <p className="hint">這幾件還會變，定了才會移到「已經定案的」。</p>
      <ul className="group">
        {open.map((part) => (
          <li key={part.key}>
            <OpenPartRow token={token} part={part} />
          </li>
        ))}
      </ul>
    </ShareFold>
  )
}

function AgreedDesign({ token, agreed: found, progress }: { token: string; agreed: Agreed; progress: Parameters<typeof settledDesign>[1] }) {
  const { agreed, open } = settledDesign(found, progress)
  const { spaces, sizes, documents } = agreed
  useSectionHash(true)
  const cabinets = spaces.flatMap((space) => space.cabinets)
  const materials = spaces.flatMap((space) => space.selections.flatMap(({ item, spec, note = '' }) => [item, spec, note]))
  return (
    <>
      <OpenParts token={token} open={open} />
      {spaces.length + sizes.length + documents.length === 0 ? (
        <p className="empty">還沒有定案的內容。</p>
      ) : (
        <section className="agreed-settled" aria-labelledby="agreed-settled-title">
          <h2 id="agreed-settled-title">已經定案的</h2>
          <p className="hint">這裡都是您確認過{spaces.some(({ selections }) => selections.some(({ inPerson }) => inPerson)) && '或見面時選'}的，點一個空間看內容；金額以報價單和變更單為準。</p>
          <PlainTerms texts={[...cabinets.flatMap(cabinetTexts), ...materials]} />
          {spaces.map((space, index) => (
            <SpaceSection key={space.space} id={`agreed-space-${index}`} token={token} space={space} open={spaces.length === 1} />
          ))}
          {sizes.length > 0 && (
            <ShareFold id="agreed-sizes" title="家電與家具尺寸" meta={`${sizes.length} 件`} className="agreed-space">
              <Lines lines={sizes}>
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
            </ShareFold>
          )}
          {documents.length > 0 && (
            <ShareFold id="agreed-documents" title="確認過的文件" meta={`${documents.length} 份`} className="agreed-space">
              <Lines lines={documents}>{(document) => <DocumentLine token={token} document={document} />}</Lines>
            </ShareFold>
          )}
        </section>
      )}
    </>
  )
}

export default AgreedDesign
