import { sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import type { ShareView, Studio } from '../../api/types.ts'
import FinishChangeList from '../FinishChangeList.tsx'
import Money from '../Money.tsx'
import StatusBadge from '../StatusBadge.tsx'
import TapeMeasure from '../TapeMeasure.tsx'
import { runningTotals, todayInTaipei } from '../../lib/format.ts'
import { formatDayRange } from '../../lib/schedule.ts'
import ClientRequestSection from './ClientRequestSection.tsx'
import ClientTodos from './ClientTodos.tsx'
import DocumentList from './DocumentList.tsx'
import RepairSection from './RepairSection.tsx'
import ScheduleChart from './ScheduleChart.tsx'
import type { UpdateProps } from './updateProps.ts'
import WarrantyCard from './WarrantyCard.tsx'

type ProgressViewProps = UpdateProps & {
  progress: NonNullable<ShareView['progress']>
  studio?: Studio
}

function ProgressView({ token, progress, studio, onUpdated }: ProgressViewProps) {
  const [reporting, setReporting] = useState(false)
  const startReport = () => {
    flushSync(() => setReporting(true))
    document.getElementById('repair-section')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }
  const shownStatus = (status: string) => (status === 'overdue' ? 'requested' : status)
  return (
    <section className="stack">
      <ClientTodos todos={progress.todos} />
      <ClientRequestSection
        token={token}
        requests={progress.requests}
        changeOrders={progress.changeOrders}
        canRequest={progress.canRequest}
        onUpdated={onUpdated}
      />
      {progress.warranty && (
        <WarrantyCard
          warranty={progress.warranty}
          trades={progress.schedule.map((item) => item.trade)}
          studio={studio}
          canRepair={progress.canRepair}
          onReport={startReport}
        />
      )}
      <RepairSection
        token={token}
        repairs={progress.repairs}
        canRepair={progress.canRepair}
        reporting={reporting}
        promptElsewhere={progress.warranty !== null}
        onReportingChange={setReporting}
        onUpdated={onUpdated}
      />
      {progress.upcoming.length > 0 && (
        <>
          <h2>接下來兩週進場</h2>
          <ul className="group">
            {progress.upcoming.map((item, index) => (
              <li key={`${item.trade}-${item.startsOn}-${index}`} className="group__item">
                <div className="row">
                  <span className="group__title">{item.trade}</span>
                  <span className="muted">{formatDayRange(item.startsOn, item.endsOn)}</span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <ScheduleChart items={progress.schedule} today={todayInTaipei()} />
      <DocumentList token={token} documents={progress.documents} />
      {progress.finishChanges.length > 0 && (
        <>
          <h2>工期調整</h2>
          <FinishChangeList changes={progress.finishChanges} />
        </>
      )}
      <h2>付款進度</h2>
      <TapeMeasure
        total={progress.summary.contractTotal}
        filled={progress.summary.paidTotal}
        label="已付"
        marks={runningTotals(progress.payments.slice(0, -1).map((payment) => payment.amount))}
      />
      <ol className="group timeline">
        {progress.payments.map((payment) => (
          <li key={payment.id} className={`timeline__step timeline__step--${payment.status === 'paid' ? 'paid' : 'pending'}`}>
            <div className="group__item">
              <div className="row">
                <span>
                  {payment.name} <StatusBadge status={shownStatus(payment.status)} />
                </span>
                <Money amount={payment.amount} />
              </div>
            </div>
          </li>
        ))}
      </ol>
      {progress.designFees.length > 0 && (
        <>
          <h2>設計費</h2>
          <ul className="group">
            {progress.designFees.map((fee) => (
              <li key={fee.id} className="group__item">
                <div className="row">
                  <span>
                    {fee.name} <StatusBadge status={shownStatus(fee.status)} />
                  </span>
                  <Money amount={fee.amount} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {progress.changeOrders.length > 0 && (
        <>
          <h2>變更紀錄</h2>
          <ul className="group">
            {progress.changeOrders.map((order) => (
              <li key={order.id} className="group__item">
                <div className="row">
                  <span className="group__title">
                    #{order.number} {order.title}
                  </span>
                  <Money amount={order.total} />
                </div>
                <span>
                  <StatusBadge status={order.status} />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {progress.selections.length > 0 && (
        <>
          <h2>已確認的選材</h2>
          <ul className="group">
            {progress.selections.map((selection) => {
              const title = [selection.location, selection.item].filter(Boolean).join('・')
              return (
                <li key={selection.id} className="group__item">
                  <span className="group__title">{title}</span>
                  <span>{selection.spec}</span>
                  {selection.photoIds.length > 0 && (
                    <div className="photo-grid">
                      {selection.photoIds.map((id) => (
                        <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
                          <img src={thumbUrl(sharePhotoUrl(token, id))} alt={`${title} 樣品照片`} loading="lazy" />
                        </a>
                      ))}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
      <h2>施工日誌</h2>
      {progress.siteLogs.length === 0 && <p className="empty">尚無日誌。</p>}
      {progress.siteLogs.length > 0 && (
        <ul className="group">
          {progress.siteLogs.map((log) => (
            <li key={log.id} className="group__item">
              <strong>{log.logDate}</strong>
              <p className="pre-wrap">{log.summary}</p>
              {log.photoIds.length > 0 && (
                <div className="photo-grid">
                  {log.photoIds.map((id) => (
                    <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
                      <img src={thumbUrl(sharePhotoUrl(token, id))} alt={`${log.logDate} 施工照片`} loading="lazy" />
                    </a>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default ProgressView
