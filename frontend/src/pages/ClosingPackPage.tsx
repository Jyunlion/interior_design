import { Link, useParams } from 'react-router'
import type { ShareClosing, ShareMoneyLine, ShareView } from '../api/types.ts'
import Money from '../components/Money.tsx'
import SettlementStatement from '../components/SettlementStatement.tsx'
import PrintButton from '../components/share/PrintButton.tsx'
import StudioFooter from '../components/StudioFooter.tsx'
import DocumentList from '../components/share/DocumentList.tsx'
import ShareLoading from '../components/share/ShareLoading.tsx'
import ShareTopBar from '../components/share/ShareTopBar.tsx'
import { slashDate } from '../lib/dateText.ts'
import { formatDate } from '../lib/format.ts'
import { signedDueNote } from '../lib/settlementPaid.ts'
import { longestWarranty } from '../lib/warranty.ts'
import { useProgressExtra } from '../lib/useProgressExtra.ts'
import { useStudioLook } from '../lib/useStudioLook.ts'
import { shareApi } from '../api/share.ts'

type Progress = NonNullable<ShareView['progress']>

function Warranty({ progress, token, studioPhone }: { progress: Progress; token: string; studioPhone?: string }) {
  const warranty = progress.warranty
  if (!warranty) {
    return <p className="muted">本案沒有保固資料。</p>
  }
  const lines = [...warranty.items, { ...warranty, trade: '其他工程', note: '' }]
  const overall = warranty.items.length > 0 ? longestWarranty(lines) : warranty
  return (
    <>
      <p>
        起算日 {slashDate(warranty.startsOn)}・保固到期日 {slashDate(overall.endsOn)}
        {warranty.items.length > 0 && '（最長的一項）'}
      </p>
      {warranty.items.length > 0 ? (
        <ul className="group">
          {lines.map((line) => (
            <li key={line.trade} className="group__item">
              <span className="group__title">
                {line.trade} {line.months} 個月
              </span>
              <span className="muted">
                到期日 {slashDate(line.endsOn)}
                {line.note && `・${line.note}`}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">保固期 {warranty.months} 個月。</p>
      )}
      <p className="hint">保固範圍與條件以合約為準。</p>
      <p>
        保固期間有狀況，請開啟{' '}
        <Link className="no-print" to={`/s/${token}`}>
          進度連結
        </Link>
        <span className="print-only">進度連結</span>
        拍照報修{studioPhone && `，或電話聯絡 ${studioPhone}`}。
      </p>
    </>
  )
}

function CareNotes({ guides }: { guides: NonNullable<Progress['careGuides']> }) {
  return (
    <div className="stack">
      {guides.map((guide) => (
        <div key={guide.trade}>
          <strong>{guide.trade}</strong>
          <ul className="closing-pack__tips">
            {guide.tips.map((tip, index) => (
              <li key={`${index}:${tip}`}>{tip}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

function Handover({ handover }: { handover: NonNullable<ShareClosing['handover']> }) {
  return (
    <>
      <p>
        {handover.signedBy} 於 {formatDate(handover.signedAt)} 簽收交屋
      </p>
      <ul className="group">
        {handover.items.map((item, index) => (
          <li key={`${item.name}-${index}`} className="group__item">
            <span className="group__title">
              {item.name} ×{item.quantity}
            </span>
            <span className="muted">
              {item.receivedAt ? `${formatDate(item.receivedAt)} 已收到` : '未勾收到'}
              {item.note && `・${item.note}`}
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}

function retentionDays(lines: ShareMoneyLine[]): string {
  const days = lines.flatMap((line) => (line.retention && !line.retentionDue && line.retentionDueOn ? [line.retentionDueOn] : []))
  return [...new Set(days)].map((day) => `${slashDate(day)} 起`).join('、')
}

function Payments({ progress }: { progress: Progress }) {
  const money = progress.money
  const sections = [
    { title: '工程款', section: money.construction },
    { title: '設計費', section: money.designFees },
    { title: '代墊款', section: money.advances },
  ].filter(({ section }) => section.lines.length > 0)
  return (
    <>
      <dl className="statement__rows">
        <div className="statement__row">
          <dt>合約總額（含變更單）</dt>
          <dd>
            <Money amount={money.construction.total} />
          </dd>
        </div>
        <div className="statement__row">
          <dt>已付合計</dt>
          <dd>
            <Money amount={money.paidTotal} />
          </dd>
        </div>
        {money.retentionHeld > 0 && (
          <div className="statement__row">
            <dt>
              保留款，日後再付
              <small>{retentionDays(money.construction.lines)}</small>
            </dt>
            <dd>
              <Money amount={money.retentionHeld} />
            </dd>
          </div>
        )}
        <div className="statement__row statement__row--due">
          <dt>尚未付合計</dt>
          <dd>
            <Money amount={money.remainingTotal} />
          </dd>
        </div>
      </dl>
      {sections.map(({ title, section }) => (
        <div key={title}>
          <h3>{title}</h3>
          <ul className="group">
            {section.lines.map((line, index) => (
              <li key={`${line.name}-${index}`} className="group__item">
                <span className="group__title">{line.name}</span>
                <span>
                  <Money amount={line.amount} />
                  <span className="muted">
                    {' '}
                    ・{line.status === 'paid' && line.paidOn ? `${slashDate(line.paidOn)} 已收款${line.receiptNo ? `・收據 ${line.receiptNo}` : ''}` : '尚未收款'}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  )
}

function ClosingPackPage() {
  const token = useParams().token ?? ''
  const { loaded, failure, retry } = useProgressExtra(token, shareApi.getShareClosing, '這個連結沒有結案資料')

  useStudioLook(loaded?.view.color)

  if (!loaded) {
    return <ShareLoading token={token} title="還沒有結案資料" failure={failure} onRetry={retry} />
  }
  const { view, progress, extra: closing } = loaded
  const careGuides = progress.careGuides ?? []
  return (
    <main className="page share-page closing-pack">
      <header className="doc-header">
        <ShareTopBar logo={view.logo} studioName={view.studio?.name} />
        <p className="doc-header__kind">
          {view.studio?.name && `${view.studio.name}・`}結案資料
        </p>
        <h1>{view.case.name}</h1>
        {view.case.address && !view.case.name.includes(view.case.address) && <p className="muted doc-header__address">{view.case.address}</p>}
        {progress.acceptedAt && (
          <p>
            驗收日期 {formatDate(progress.acceptedAt)}
            {progress.acceptedBy && `・${progress.acceptedBy} 簽收驗收`}
          </p>
        )}
      </header>
      <section className="stack closing-pack__section" aria-labelledby="closing-warranty">
        <h2 id="closing-warranty">保固卡</h2>
        <Warranty progress={progress} token={token} studioPhone={view.studio?.phone} />
      </section>
      {careGuides.length > 0 && (
        <section className="stack closing-pack__section" aria-labelledby="closing-care">
          <h2 id="closing-care">保養須知</h2>
          <CareNotes guides={careGuides} />
        </section>
      )}
      {closing.handover && (
        <section className="stack closing-pack__section" aria-labelledby="closing-handover">
          <h2 id="closing-handover">交屋點交</h2>
          <Handover handover={closing.handover} />
        </section>
      )}
      {progress.documents.length > 0 && (
        <section className="stack closing-pack__section" aria-labelledby="closing-documents">
          <h2 id="closing-documents">最終圖面與合約</h2>
          <DocumentList token={token} documents={progress.documents} heading="" revisions="note" />
        </section>
      )}
      <section className="stack closing-pack__section" aria-labelledby="closing-payments">
        <h2 id="closing-payments">付款紀錄</h2>
        <Payments progress={progress} />
      </section>
      {closing.settlement && (
        <section className="stack closing-pack__section" aria-labelledby="closing-settlement">
          <h2 id="closing-settlement">完工結算單</h2>
          <p className="muted">
            第 {closing.settlement.version} 版・{closing.settlement.confirmedBy} 於 {formatDate(closing.settlement.confirmedAt)} 確認
          </p>
          <SettlementStatement settlement={closing.settlement.settlement} refunds={closing.settlement.refunds} pastNote={signedDueNote(closing.settlement)} />
        </section>
      )}
      {view.studio && <StudioFooter studio={view.studio} />}
      <div className="button-row no-print">
        <PrintButton variant="primary" onPrint={() => window.print()}>
          列印或存成 PDF
        </PrintButton>
        <Link className="button button--quiet" to={`/s/${token}`}>
          回進度連結
        </Link>
      </div>
    </main>
  )
}

export default ClosingPackPage
