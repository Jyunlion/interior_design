import type { CSSProperties } from 'react'
import { Link, useLocation } from 'react-router'
import type { Case, PaymentMilestone, Payments } from '../../api/types.ts'
import { tapeRatio } from '../../lib/format.ts'
import { whenBillableText } from '../../lib/installmentFold.ts'
import { lateDaysOf, owedNow, sumAmounts, type TapeStage, tapeStages } from '../../lib/paymentStory.ts'
import Money from '../Money.tsx'
import '../../styles/case-money.css'
import { installmentAnchor } from '../../lib/casePlaces.ts'
import { netReceived, refundedNote } from '../../lib/refundText.ts'
import { installmentLabel } from '../../lib/installments.ts'
import { roughTime } from '../../lib/moneyLineState.ts'

const narrowestNumbered = 5

type Props = { caseData: Case; payments: Payments; confirmed: boolean; ready: PaymentMilestone[]; next?: PaymentMilestone; today: string }

function PaymentStory({ caseData, payments, confirmed, ready, next, today }: Props) {
  const { designFees, milestones, advances, outlook } = payments
  const { contractTotal, refundedTotal = 0 } = caseData.summary
  const byContract = confirmed && milestones.length > 0
  const stages = byContract ? milestones : designFees
  if (stages.length === 0) {
    return null
  }
  const total = byContract ? contractTotal : sumAmounts(designFees)
  const received = byContract ? netReceived(caseData.summary) : designFees.reduce((sum, { paidAmount }) => sum + paidAmount, 0)
  const owed = owedNow([...designFees, ...milestones, ...advances], today)
  const upcoming = ready.length > 0 ? ready : next ? [next] : []
  const estimated = next && outlook?.estimates[next.id]
  const upcomingNote = ready.length > 0 || !next ? '' : estimated ? roughTime(estimated, today) : whenBillableText(next, undefined, today)

  return (
    <section className="payment-story" aria-label="收款進度">
      <StoryHead label={byContract ? '已收工程款' : '已收設計費'} whole={byContract ? '合約' : '共'} received={received} total={total} />
      <StageTape stages={tapeStages(stages, total, ready)} label={byContract ? '工程款各期' : '設計費各期'} />
      {byContract && refundedTotal > 0 && <p className="muted">{refundedNote(refundedTotal)}</p>}
      <div className="payment-story__now">
        <Now title={ready.length > 0 ? '現在可以請' : '下一期'} swatch={ready.length > 0 ? 'ready' : 'later'} stages={upcoming} amount={sumAmounts(upcoming)} note={upcomingNote} none="都請完了" />
        <Now title="業主還沒付" swatch="billed" stages={owed.waiting} amount={owed.total} late={owed.lateDays} today={today} none="沒有欠款" />
      </div>
    </section>
  )
}

function StoryHead({ label, whole, received, total }: { label: string; whole: string; received: number; total: number }) {
  return (
    <p className="payment-story__head">
      <span>
        {label}
        <Money className="payment-story__received" amount={received} />
      </span>
      <span className="muted">
        {Math.round(tapeRatio(received, total) * 100)}%／{whole} <Money amount={total} />
      </span>
    </p>
  )
}

function StageTape({ stages, label }: { stages: TapeStage[]; label: string }) {
  const words = stages.map(({ number, paid, state }) => `第 ${number} 期${paid >= 100 ? '已收' : paid > 0 ? '收了一部分' : { billed: '已請款', ready: '可以請', later: '還沒到' }[state]}`)
  return (
    <div className="stage-tape" role="img" aria-label={`${label}：${words.join('、')}`}>
      {stages.map((stage) => (
        <span key={stage.id} className={`stage-tape__stage stage-tape__stage--${stage.state}`} style={{ left: `${stage.from}%`, width: `${stage.width}%`, '--paid': `${stage.paid}%` } as CSSProperties}>
          {stage.width >= narrowestNumbered && stage.number}
        </span>
      ))}
    </div>
  )
}

type NowProps = { title: string; swatch: 'ready' | 'later' | 'billed'; stages: PaymentMilestone[]; amount: number; note?: string; late?: number; today?: string; none: string }

function Now({ title, swatch, stages, amount, note, late = 0, today = '', none }: NowProps) {
  const { search } = useLocation()
  const target = stages.find((stage) => late > 0 && lateDaysOf(stage, today) === late) ?? stages[0]
  const label = (
    <span className="payment-story__label">
      <span className={`stage-swatch stage-swatch--${swatch}`} aria-hidden="true" />
      {title}
    </span>
  )
  if (!target) {
    return (
      <div className="payment-story__figure">
        {label}
        <span className="muted">{none}</span>
      </div>
    )
  }
  return (
    <Link className="payment-story__figure" to={{ search, hash: installmentAnchor(target.id) }} replace>
      {label}
      <Money className="payment-story__amount" amount={amount} />
      <span className={late > 0 ? 'text-danger' : 'muted'}>{late > 0 ? `逾期 ${late} 天` : stages.length > 1 ? `${stages.length} 期` : installmentLabel(target)}</span>
      {note && <span className="payment-story__when muted">{note}</span>}
    </Link>
  )
}

export default PaymentStory
