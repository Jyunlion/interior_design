import type { ShareView, Studio } from '../../api/types.ts'

type CardWarranty = NonNullable<NonNullable<ShareView['progress']>['warranty']>

type WarrantyCardProps = {
  warranty: CardWarranty
  trades: string[]
  studio?: Studio
  canRepair: boolean
  onReport: () => void
}

const statusLabels: Record<CardWarranty['status'], { text: string; badge: string }> = {
  active: { text: '保固中', badge: 'confirmed' },
  expiring: { text: '即將到期', badge: 'warning' },
  expired: { text: '已過保固', badge: 'overdue' },
}

function slashDate(isoDate: string): string {
  return isoDate.replaceAll('-', '/')
}

function remaining(warranty: CardWarranty): string {
  if (warranty.status === 'expired') {
    return `已於 ${slashDate(warranty.endsOn)} 到期`
  }
  if (warranty.daysLeft === 0) {
    return '今天是保固最後一天'
  }
  return `還有 ${warranty.daysLeft} 天`
}

function uniqueTrades(trades: string[]): string[] {
  return [...new Set(trades.map((trade) => trade.trim()).filter(Boolean))]
}

function WarrantyCard({ warranty, trades, studio, canRepair, onReport }: WarrantyCardProps) {
  const label = statusLabels[warranty.status]
  const covered = uniqueTrades(trades)
  const expired = warranty.status === 'expired'
  return (
    <section className={`card stack warranty-card warranty-card--${warranty.status}`} aria-labelledby="warranty-card-title">
      <div className="row">
        <h2 id="warranty-card-title">保固卡</h2>
        <span className={`badge badge--${label.badge}`}>{label.text}</span>
      </div>
      <p className="warranty-card__remaining">{remaining(warranty)}</p>
      <dl className="warranty-card__dates">
        <div>
          <dt>起算日</dt>
          <dd>{slashDate(warranty.startsOn)}</dd>
        </div>
        <div>
          <dt>到期日</dt>
          <dd>{slashDate(warranty.endsOn)}</dd>
        </div>
        <div>
          <dt>保固期</dt>
          <dd>{warranty.months} 個月</dd>
        </div>
      </dl>
      {covered.length > 0 && (
        <p>
          <span className="muted">本案施作工種：</span>
          {covered.join('、')}
        </p>
      )}
      <p className="hint">保固範圍與條件以合約為準。</p>
      {canRepair && (
        <>
          <p>{expired ? '已過保固期仍可報修，設計師會與您聯絡確認處理方式與費用。' : '家裡有狀況，拍照報修即可，設計師會安排師傅處理，不用自己找工班。'}</p>
          <button type="button" className="button button--primary no-print" onClick={onReport}>
            我要報修
          </button>
        </>
      )}
      {studio && (studio.phone || studio.lineId) && (
        <div className="warranty-card__contact">
          <span className="muted">報修聯絡{studio.name && `：${studio.name}`}</span>
          {studio.phone && (
            <a className="button button--secondary" href={`tel:${studio.phone.replace(/[^\d+]/g, '')}`}>
              撥打 {studio.phone}
            </a>
          )}
          {studio.lineId && <span>LINE ID {studio.lineId}</span>}
        </div>
      )}
    </section>
  )
}

export default WarrantyCard
