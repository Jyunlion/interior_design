import type { ChangeOrder, Quote, ShareAgreedProposal, ShareConfirmedList, ShareSignedDesignAgreement, ShareView, WorkCalendar } from '../../api/types.ts'
import Money from '../Money.tsx'
import ClientStatusBadge from './ClientStatusBadge.tsx'
import { formatDate, changeAmountText } from '../../lib/format.ts'
import { leftOpenText } from '../../lib/leftOpen.ts'
import { clientDocumentListId, type OpenedDocument } from '../../lib/clientDocuments.ts'
import ChangeOrderView from './ChangeOrderView.tsx'
import DocumentLink from './DocumentLink.tsx'
import QuoteView from './QuoteView.tsx'
import ShareFold from './ShareFold.tsx'
import { shareProgressSignatureUrl } from '../../api/shareUrls.ts'

type Progress = NonNullable<ShareView['progress']>

function contractFor(order: ChangeOrder, summary: Progress['summary']): ShareView['contract'] {
  if (summary.confirmedQuoteTotal === 0) {
    return undefined
  }
  const other = summary.approvedChangeTotal - (order.status === 'approved' ? order.total : 0)
  return { quoteTotal: summary.confirmedQuoteTotal, otherApprovedChange: other }
}

type DocumentListProps = {
  lists: ShareConfirmedList[]
  designAgreement?: ShareSignedDesignAgreement
  constructionContract?: ShareSignedDesignAgreement
  proposals?: ShareAgreedProposal[]
  quote: Quote | null
  changeOrders: ChangeOrder[]
  onOpen: (document: OpenedDocument) => void
}

function SignedDocumentRow({ name, signed }: { name: string; signed: ShareSignedDesignAgreement }) {
  return (
    <li>
      <DocumentLink className="group__link" token={signed.token}>
        <span className="group__main">
          <span className="group__title">
            {name}（第 {signed.version} 版）
          </span>
          <span className="muted">{formatDate(signed.confirmedAt)} 簽名</span>
        </span>
        <span className="client-doc__aside">
          <Money amount={signed.total} />
          <span className="chevron" aria-hidden="true">
            ›
          </span>
        </span>
      </DocumentLink>
    </li>
  )
}

export function ClientDocumentList({ lists, designAgreement, constructionContract, proposals = [], quote, changeOrders, onOpen }: DocumentListProps) {
  const hasDesign = proposals.length > 0 || Boolean(designAgreement) || lists.length > 0
  if (!hasDesign && !constructionContract && !quote && changeOrders.length === 0) {
    return null
  }
  const count = lists.length + proposals.length + changeOrders.length + (designAgreement ? 1 : 0) + (constructionContract ? 1 : 0) + (quote ? 1 : 0)
  return (
    <ShareFold id={clientDocumentListId} title={hasDesign ? '設計、報價與變更紀錄' : '報價與變更紀錄'} meta={`${count} 份`}>
      <ul className="group">
        {lists.map((list) => (
          <li key={list.token}>
            <DocumentLink className="group__link" token={list.token}>
              <span className="group__main">
                <span className="group__title">{list.title}</span>
                <span className="muted">{formatDate(list.confirmedAt)} 確認{list.undecided ? `，${leftOpenText(list.undecided)}` : ''}</span>
              </span>
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </DocumentLink>
          </li>
        ))}
        {designAgreement && <SignedDocumentRow name="設計委託單" signed={designAgreement} />}
        {proposals.map((proposal) => (
          <li key={`proposal-${proposal.id}`}>
            <DocumentLink className="group__link" token={proposal.token}>
              <span className="group__main">
                <span className="group__title">設計提案：{proposal.title}</span>
                <span className="muted">{formatDate(proposal.confirmedAt)} 選定</span>
              </span>
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </DocumentLink>
          </li>
        ))}
        {quote && (
          <li>
            <button type="button" className="group__link" onClick={() => onOpen({ kind: 'quote' })}>
              <span className="group__main">
                <span className="group__title">報價單（第 {quote.version} 版）</span>
                <span className="muted">{quote.confirmedAt && `${formatDate(quote.confirmedAt)} 確認`}</span>
              </span>
              <span className="client-doc__aside">
                <Money amount={quote.total} />
                <span className="chevron" aria-hidden="true">
                  ›
                </span>
              </span>
            </button>
          </li>
        )}
        {constructionContract && <SignedDocumentRow name="工程合約書" signed={constructionContract} />}
        {changeOrders.map((order) => (
          <li key={order.id}>
            <button type="button" className="group__link" onClick={() => onOpen({ kind: 'change', id: order.id })}>
              <span className="group__main">
                <span className="group__title">
                  #{order.number} {order.title}
                </span>
                <span>
                  <ClientStatusBadge status={order.status} />
                </span>
              </span>
              <span className="client-doc__aside">
                <span className="money">{changeAmountText(order.total)}</span>
                <span className="chevron" aria-hidden="true">
                  ›
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </ShareFold>
  )
}

type DocumentDetailProps = {
  token: string
  progress: Progress
  opened: OpenedDocument
  finishOn?: string
  calendar?: WorkCalendar
  onClose: () => void
}

export function ClientDocumentDetail({ token, progress, opened, finishOn, calendar, onClose }: DocumentDetailProps) {
  const order = opened.kind === 'change' ? progress.changeOrders.find((candidate) => candidate.id === opened.id) : undefined
  const quote = opened.kind === 'quote' ? progress.quote : undefined
  return (
    <section className="stack">
      <button type="button" className="button button--secondary no-print" onClick={onClose}>
        ‹ 回到施工進度
      </button>
      {quote && (
        <>
          <h2>報價單</h2>
          <QuoteView token={token} quote={quote} readOnly signatureSrc={shareProgressSignatureUrl(token, 'quote', quote.id)} onUpdated={() => undefined} />
        </>
      )}
      {order && (
        <ChangeOrderView
          token={token}
          order={order}
          contract={contractFor(order, progress.summary)}
          finishOn={finishOn}
          calendar={calendar}
          readOnly
          signatureSrc={shareProgressSignatureUrl(token, 'change_order', order.id)}
          onUpdated={() => undefined}
        />
      )}
      {!quote && !order && <p className="empty">找不到這份文件，可能已被設計師收回。</p>}
    </section>
  )
}
