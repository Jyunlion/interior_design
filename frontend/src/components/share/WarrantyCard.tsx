import type { ShareView, Studio } from '../../api/types.ts'
import { warrantyCardId } from '../../lib/afterAcceptance.ts'
import { telHref } from '../../lib/contactLinks.ts'
import { slashDate } from '../../lib/dateText.ts'
import { longestWarranty } from '../../lib/warranty.ts'
import { warrantyLines } from '../../lib/warrantyTape.ts'
import WarrantyTape from './WarrantyTape.tsx'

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
  const lines = warrantyLines(warranty)
  const itemized = lines.length > 0
  const overall = itemized ? longestWarranty(lines) : warranty
  const label = statusLabels[overall.status]
  const covered = uniqueTrades(trades)
  const expired = overall.status === 'expired'
  return (
    <section className={`card stack warranty-card warranty-card--${overall.status}`} aria-labelledby={warrantyCardId}>
      <div className="row">
        <h2 id={warrantyCardId}>保固卡</h2>
        <span className={`badge badge--${label.badge}`}>{label.text}</span>
      </div>
      {!itemized && <p className="warranty-card__remaining">{remaining(warranty)}</p>}
      <WarrantyTape warranty={warranty} />
      {!itemized && covered.length > 0 && (
        <p>
          <span className="muted">本案施作工種：</span>
          {covered.join('、')}
        </p>
      )}
      {overall.status === 'expiring' && canRepair && (
        <p className="notice notice--warning">保固剩 {overall.daysLeft} 天到期，請趁這段時間檢查家裡，有任何狀況在到期前拍照報修。</p>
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
            <a className="button button--secondary" href={telHref(studio.phone)}>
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
